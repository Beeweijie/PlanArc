from decimal import Decimal
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi import HTTPException

from backend.bootstrap import initialise
from backend.clients.repository import read, update_client
from backend.core import database
from backend.domain.models import AdviceCase, Record
from backend.financial_files import routes as api
from backend.financial_files.schemas import BaselineUpdate, NewFile
from backend.planning.retirement import retirement_report


class Variations(TestCase):
    cid = "retirement-outlook-demo"

    def setUp(self):
        self.enterContext(patch.object(database, "DATA", Path(self.enterContext(TemporaryDirectory()))))
        initialise()
        self.actual = self.files()["current-review"]
        self.actual.records[0].notes = "Confirmed at meeting"
        self.save(self.actual)
        self.one = self.create("first", self.actual, annual_target=4000)
        self.two = self.create("second", self.one, annual_super_draw=5000)

    def files(self):
        with database.transaction() as db:
            return {f.id: f for f in read(db, self.cid).plans}

    def create(self, fid, source, **changes):
        data = NewFile(id=fid, name=fid, source_id=source.id, source_version=source.version,
                       as_of=source.as_of, kind="Plan", **changes)
        return api.create_financial_file(self.cid, data)["client"].plans[-1]

    def save(self, file):
        return api.save_financial_file(self.cid, file.id, file)["client"]

    def test_two_independent_generations_and_excess_cash(self):
        two = self.two
        self.assertEqual((two.root_actual_id, two.root_actual_version), ("current-review", 2))
        self.assertEqual((two.copied_from, two.copied_version, two.generation_method), ("first", 1, "variation"))
        self.assertIsNotNone(two.created_at)
        self.assertEqual(two.planning.retirement.annual_target, 4000)
        self.assertEqual(two.planning.retirement.annual_super_draw, 5000)
        self.assertEqual(self.files()["current-review"].planning.retirement.annual_target, 40500)
        self.assertIsNone(self.files()["first"].planning.retirement.annual_super_draw)
        row = retirement_report(two)["rows"][0]
        amount = lambda value: round(Decimal(value) / row["spending_price_factor"])
        self.assertEqual(amount(row["draws"]["super"]), 5000)
        self.assertEqual(amount(row["cash_carried"]), 1000)
        self.assertEqual(amount(sum(row["spending_sources"].values())), 4000)
        self.assertEqual(row["closing_today"], retirement_report(self.one)["rows"][0]["closing_today"])
        self.assertEqual(len(api.baseline(self.cid, two.id)["overrides"]), 1)
        self.create("second", self.one, annual_super_draw=5000)
        self.assertEqual(len(api.versions(self.cid, two.id)), 1)

    def test_draw_cap_zero_minimum_and_release(self):
        settings = self.two.planning.retirement
        settings.funding_accounts = settings.funding_accounts[:1]
        settings.annual_super_draw = Decimal(0)
        result = retirement_report(self.two)
        self.assertEqual(result["first_year"]["super_draw"], 0)
        self.assertEqual(result["first_year"]["gap"], result["first_year"]["target"])
        settings.funding_accounts[0].minimum_draw_pct = Decimal(5)
        self.assertGreater(retirement_report(self.two)["first_year"]["super_draw"], 0)
        settings.funding_accounts[0].access_date = self.two.as_of.replace(year=2041)
        self.assertEqual(retirement_report(self.two)["first_year"]["super_draw"], 0)

    def test_pinned_history_selective_update_and_unchanged_descendant(self):
        child = self.create("third", self.two)
        self.one.planning.retirement.annual_target = Decimal(4200)
        self.one.planning.retirement.annual_super_draw = Decimal(6000)
        self.one.records[0].notes = "Updated"
        self.one.records.append(Record(id="cash/a", name="Another bank", kind="Cash", amount=12))
        self.save(self.one)
        self.assertEqual(self.files()["second"], self.two)
        self.assertEqual(api.baseline(self.cid, "second")["source"]["planning"]["retirement"]["annual_target"], 4000)
        preview = api.review_baseline(self.cid, "second", "first")
        self.assertEqual(len(preview["changes"]), 4)
        accept = [r["key"] for r in preview["changes"] if not r["overridden"]]
        self.assertEqual(len(accept), 3)
        request = BaselineUpdate(version=1, source_id="first", source_version=2, accept=accept)
        api.update_baseline(self.cid, "second", request)
        files = self.files()
        revised = files["second"]
        self.assertEqual(revised.planning.retirement.annual_target, 4200)
        self.assertEqual(revised.planning.retirement.annual_super_draw, 5000)
        self.assertEqual(revised.records[-1].id, "cash/a")
        self.assertEqual(revised.records[0].notes, "Updated")
        self.assertEqual(files["third"], child)
        self.assertEqual(files["first"], self.one)
        self.assertEqual((revised.version, revised.copied_version), (2, 2))
        versions = api.versions(self.cid, "second")
        self.assertEqual([(r["version"], r["source_version"]) for r in versions], [(2,2), (1,1)])
        self.assertEqual(versions[1]["annual_target"], 4000)
        with self.assertRaises(HTTPException):
            api.update_baseline(self.cid, "second", request)

    def test_rebase_preserves_edited_budget_and_rejects_stale_source(self):
        self.actual.planning.retirement.annual_target = Decimal(9900)
        self.save(self.actual)
        self.assertTrue(api.review_baseline(self.cid, "first", self.actual.id)["changes"][0]["overridden"])
        change = BaselineUpdate(version=1, source_id=self.actual.id, source_version=2, accept=[])
        with self.assertRaises(HTTPException):
            api.update_baseline(self.cid, "first", change)
        change.source_version = 3
        api.update_baseline(self.cid, "first", change)
        self.assertEqual(self.files()["first"].root_actual_version, 3)
        self.assertEqual(self.files()["first"].planning.retirement.annual_target, 4000)
        self.assertEqual(self.files()["second"].root_actual_version, 2)
        with self.assertRaises(HTTPException):
            api.review_baseline(self.cid, "first", "second")

    def test_lineage_is_server_owned_and_case_scoped(self):
        self.two.copied_from = "second"
        self.two.root_actual_version = 99
        self.save(self.two)
        self.assertEqual((self.two.copied_from, self.two.root_actual_version), ("first", 2))
        case = AdviceCase(title="Retirement", file_ids=["first"])
        update_client(self.cid, lambda c: c.model_copy(update={"cases":[case]}))
        with self.assertRaises(HTTPException):
            api.review_baseline(self.cid, "first", self.actual.id, case.id)
        with self.assertRaises(HTTPException):
            api.versions(self.cid, "second", case.id)
        self.create("inside", self.one)
        with database.transaction() as db:
            self.assertIn("inside", read(db, self.cid).cases[0].file_ids)

    def test_unversioned_legacy_and_meeting_inheritance(self):
        self.assertTrue(api.review_baseline(self.cid, "travel-budget", self.actual.id)["unverified"])
        self.assertIsNone(api.baseline(self.cid, "travel-budget")["source"])
        parent = self.files()["five-year-travel"]
        parent.planning.retirement.goals[0].annual_amount = Decimal(6000)
        self.save(parent)
        child = self.create("travel", parent, meeting_id=parent.meeting_id)
        self.assertEqual(child.meeting_id, parent.meeting_id)
        self.assertEqual(child.planning.retirement.goals[0].annual_amount, 6000)
        self.assertEqual(child.root_actual_version, 1)

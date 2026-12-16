import json
import sqlite3
from contextlib import closing
from decimal import Decimal
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from datetime import date
from fastapi import HTTPException
from backend.core import database
from backend.clients import routes as clients
from backend.financial_files import routes as files_api
from backend.planning import routes as planning
from backend import main
from backend.samples.adviser import example
from backend.domain.snapshots import load_client
from backend.domain.models import Record


class IndependentFilesTests(TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.addCleanup(patch.stopall)
        patch.object(database, "DATA", Path(self.temp.name)).start()
        self.client = example()
        with closing(sqlite3.connect(database.DATA / "folio.sqlite")) as db, db:
            db.execute("CREATE TABLE clients (id TEXT PRIMARY KEY,rev INTEGER,doc TEXT)")
            db.execute("CREATE TABLE revisions (client TEXT,rev INTEGER,doc TEXT,PRIMARY KEY(client,rev))")
            db.execute("INSERT INTO clients VALUES(?,?,?)", (self.client.id,1,self.client.model_dump_json()))

    def create(self, fid, source=None, kind="Plan"):
        result = files_api.create_financial_file(self.client.id, files_api.NewFile(
            id=fid,name=fid,kind=kind,as_of=date(2027,1,1),source_id=source))
        return next(f for f in result["client"].plans if f.id == fid)

    def test_copy_and_blank_are_independent_after_reload_and_selection(self):
        source = self.client.plans[0]
        copied = self.create("copy",source.id)
        before = copied.records[1].amount
        copied.records[1].amount += 11000
        copied.records[5].rate = Decimal("5")
        files_api.save_financial_file(self.client.id, copied.id, copied)
        current = clients.get_client(self.client.id)
        files = {f.id:f for f in current["client"].plans}
        self.assertEqual(files[source.id].records[1].amount, before)
        self.assertEqual(current["file_totals"]["copy"]["worth"] - current["file_totals"][source.id]["worth"], 11000)
        self.assertIsNone(planning.preview_plan(self.client.id, files[source.id])["interest_saved"])
        self.assertGreater(planning.preview_plan(self.client.id, files["copy"])["interest_saved"], 0)
        choice = files_api.choose(self.client.id,files_api.SelectPlan(plan_id="copy",revision=current["client"].revision))["client"].choices[-1]
        self.assertEqual(choice.plan.records[1].amount, before + 11000)
        self.assertTrue(choice.result["position"])
        blank = self.create("blank")
        self.assertEqual(blank.records, [])
        self.assertEqual(planning.preview_plan(self.client.id, blank)["position"]["assets"],0)
        newer = copied.model_copy(deep=True)
        newer.records[1].amount = Decimal("100")
        files_api.save_financial_file(self.client.id, newer.id, newer)
        reopened = clients.get_client(self.client.id)["client"].choices[-1]
        self.assertEqual(reopened.plan.records[1].amount, before + 11000)

    def test_decision_keeps_both_versions_and_retries_once(self):
        baseline = self.client.plans[0]
        plan = self.create("proposal", baseline.id)
        request = files_api.SelectPlan(plan_id=plan.id, compared_id=baseline.id, revision=2,
                                       rationale="Keep the monthly spending target.", comparison_inflation_pct="2.5")
        first = files_api.choose(self.client.id, request)["client"]
        retry = files_api.choose(self.client.id, request)["client"]
        self.assertEqual(first.revision, retry.revision)
        self.assertEqual(len(retry.choices), len(self.client.choices) + 1)
        snapshot = retry.choices[-1]
        self.assertEqual(snapshot.compared_file.id, baseline.id)
        self.assertEqual(snapshot.comparison_inflation_pct, Decimal("2.5"))
        original_name = baseline.name
        baseline.name = "Changed after selection"
        files_api.save_financial_file(self.client.id, baseline.id, baseline)
        history = clients.get_client(self.client.id)["client"].choices[-1]
        self.assertEqual(history.compared_file.name, original_name)
        self.assertEqual(history.compared_result, snapshot.compared_result)

    def test_current_strategy_decision_creates_one_independent_plan(self):
        actual = self.create("facts", self.client.plans[0].id, "Actual")
        alternative = self.create("alternative", actual.id)
        request = files_api.SelectPlan(plan_id=actual.id, compared_id=alternative.id, revision=3,
                                       keep_current=True, rationale="Keep the present budget.")
        updated = files_api.choose(self.client.id, request)["client"]
        again = files_api.choose(self.client.id, request)["client"]
        self.assertEqual(len(again.plans),len(updated.plans))
        self.assertEqual(len(again.choices),len(updated.choices))
        chosen = again.choices[-1]
        self.assertTrue(chosen.kept_current)
        self.assertEqual((chosen.plan.kind, chosen.plan.copied_from, chosen.compared_file.id), ("Plan", actual.id, alternative.id))
        self.assertEqual(next(f for f in again.plans if f.id == actual.id).version,actual.version)

    def test_same_file_conflict_different_files_can_save(self):
        a, b = self.client.plans[:2]
        stale = a.model_copy(deep=True)
        a.name = "Revised A"
        files_api.save_financial_file(self.client.id,a.id,a)
        b.name = "Revised B"
        files_api.save_financial_file(self.client.id,b.id,b)
        stale.name = "Overwriting A"
        with self.assertRaises(HTTPException) as caught:
            files_api.save_financial_file(self.client.id,stale.id,stale)
        self.assertEqual(caught.exception.status_code,409)

    def test_comparison_forecast_uses_each_unsaved_draft(self):
        file = self.create("cash plan")
        file.records = [Record(name="At call", kind="Cash", subtype="Transaction account", amount=1000, as_of=file.as_of)]
        file.confirmed_empty_groups = ["Income", "Expense"]
        first = planning.preview_plan(self.client.id, file, include_trend=True)
        file.records[0].amount += 250
        second = planning.preview_plan(self.client.id, file, include_trend=True)
        self.assertEqual(second["trend"][0]["worth"] - first["trend"][0]["worth"], 250)
        self.assertEqual(len(second["trend"]), 13)
        for key in ("date", "worth", "cash", "debt", "super"):
            self.assertEqual(second["trend"][-1][key], second["ending_position"][key])
        file.kind = "Actual"
        self.assertNotIn("trend", planning.preview_plan(self.client.id, file, include_trend=True))

    def test_latest_actual_only_updates_client_overview(self):
        f = self.create("latest actual",None,"Actual")
        f.records = [Record(name="Bank",kind="Cash",amount=15000)]
        files_api.save_financial_file(self.client.id,f.id,f)
        self.assertEqual(clients.get_client(self.client.id)["totals"]["cash"],15000)
        self.assertEqual(clients.get_client(self.client.id)["file_totals"]["recorded-position"]["cash"],32400)

    def test_legacy_files_receive_distinct_values_without_changing_raw_archive(self):
        data = self.client.model_dump(mode="json")
        del data["file_schema_version"]
        data["plans"] = data["plans"][:2]
        for plan in data["plans"]:
            for field in ("records","as_of","kind","copied_from"):
                del plan[field]
        raw = json.dumps(data)
        with closing(sqlite3.connect(database.DATA / "folio.sqlite")) as db, db:
            db.execute("UPDATE clients SET doc=? WHERE id=?",(raw,self.client.id))
        migrated = load_client(raw)
        migrated.plans[0].records[1].amount = 1
        self.assertEqual(migrated.plans[1].records[1].amount,12400)
        self.assertEqual(len(migrated.plans),3)
        self.create("first new file")
        with closing(sqlite3.connect(database.DATA / "folio.sqlite")) as db, db:
            old = db.execute("SELECT doc FROM revisions WHERE rev=1").fetchone()[0]
        self.assertEqual(old,raw)

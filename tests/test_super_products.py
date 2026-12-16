from decimal import Decimal as D
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError
from backend.core import database
from backend.bootstrap import initialise
from backend.clients.repository import read
from backend.planning.super_products import catalogue, compare, Assumptions, SaveReview, save_review


class ProductTests(TestCase):
    def setUp(self):
        self.inputs=dict(amount=240000,cash_pct=12,draw=20000,order="Cash first",risk_limit=5,horizon=7)

    def test_targets_rank_and_sources(self):
        funds=catalogue["funds"]
        self.assertEqual(len(funds),5)
        self.assertEqual([f["id"] for f in funds],["aus","art","aware","uni","host"])
        self.assertEqual(sum(len(f["options"]) for f in funds),11)
        self.assertEqual(funds,sorted(funds,key=lambda f:-f["investments"]))
        for fund in funds:
            for option in fund["options"]:
                self.assertAlmostEqual(sum(option["assets"].values()),100)
                self.assertTrue(option["url"].startswith("https://"))

    def test_sleeves_and_different_withdrawal_orders(self):
        cash=compare(Assumptions(**self.inputs))["aus"]["Balanced"]
        self.assertEqual(cash["cost"],D("1133.76"))
        self.assertEqual(cash["cash_year_five"],0)
        self.assertEqual(cash["flags"],["Longer horizon needed"])
        self.inputs["order"]="Proportional"
        pro=compare(Assumptions(**self.inputs))["aus"]["Balanced"]
        self.assertGreater(pro["cash_year_five"],0)
        self.assertEqual(pro["closing"]+pro["fees"],D(140000))

    def test_insufficient_funds_and_invalid_mix(self):
        self.inputs.update(amount=100,cash_pct=100)
        row=compare(Assumptions(**self.inputs))["aus"]["Balanced"]
        self.assertEqual(row["closing"],0)
        self.assertEqual(row["gap"],D("99900.05"))
        self.assertIn("Cash only",row["flags"])
        with self.assertRaises(ValidationError):
            Assumptions(**dict(self.inputs,cash_pct=101))

    def test_persist_review_without_altering_balance_or_retirement(self):
        path=Path(self.enterContext(TemporaryDirectory()))
        self.enterContext(patch.object(database,"DATA",path))
        initialise()
        cid="retirement-outlook-demo"
        with database.transaction() as db:
            actual=read(db,cid).plans[0]
        req=SaveReview(**self.inputs,file_version=actual.version,record_id="super",fund_id="host",
                       option="Indexed Balanced",reason="Review risk",version=catalogue["version"])
        after=save_review(cid,actual.id,req)["client"].plans[0]
        self.assertEqual(after.planning,actual.planning)
        self.assertEqual([r.amount for r in actual.records],[r.amount for r in after.records])
        self.assertEqual(next(r for r in after.records if r.kind=="Super").details.super_review.fund,"Hostplus")
        with self.assertRaises(HTTPException):
            save_review(cid,actual.id,req)
        with self.assertRaises(HTTPException):
            save_review(cid,actual.id,req.model_copy(update={"file_version":after.version,"record_id":"home"}))

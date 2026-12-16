import os
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.core import database
from backend.planning.reports import evaluate
from preview.seed import jamie
from preview.server import ADDRESS, create_app


class PreviewTests(TestCase):
    path = "/api/clients/retirement-outlook-demo"
    origin = "http://" + ADDRESS

    def setUp(self):
        self.enterContext(patch.dict(os.environ))
        self.root = Path(self.enterContext(TemporaryDirectory()))
        self.data = self.root / "data"
        self.data.mkdir()
        self.enterContext(patch.object(database, "DATA", self.data))
        site = self.root / "site"
        site.mkdir()
        (site / "guide.html").write_text("PlanArc")
        self.api = self.enterContext(TestClient(create_app(self.data, site), base_url=self.origin,
                                                headers={"origin": self.origin}))

    def client(self):
        return self.api.get(self.path).json()["client"]

    def test_database_is_disposable_and_cannot_be_reseeded(self):
        self.assertEqual(self.api.get("/guide.html").text, "PlanArc")
        self.assertEqual(self.api.get("/api/directory/summary").json()["total"], 5)
        self.assertEqual(len(self.client()["choices"]), 1)
        with self.assertRaises(RuntimeError):
            create_app(self.data, self.root / "site")

    def test_preview_guards(self):
        self.assertEqual(self.api.get(self.path, headers={"host": "elsewhere.example"}).status_code, 403)
        self.assertEqual(self.api.post(self.path + "/selection", headers={"origin": "null"}).status_code, 403)
        self.assertEqual(self.api.post(self.path + "/audio", content=b"test").status_code, 403)
        meeting = self.path + "/meetings/car-review"
        self.assertFalse(any(self.api.get(meeting + "/capabilities").json().values()))
        for mode in ("semantic", "openai", "codex"):
            blocked = self.api.post(meeting + "/draft", json={"mode": mode, "consent": True,
                "scope": {"revision": 1, "source_id": "current-review", "source_version": 1}})
            self.assertEqual(blocked.status_code, 403)
        for suffix in ("/analysis/preview", "/transcribe"):
            self.assertIn(self.api.post(meeting + suffix).status_code, (404, 405))
        sources = self.api.get(meeting + "/analysis").json()["suggestions"]
        self.assertEqual([item["turn"] for item in sources], [4, 5])

    def test_saved_travel_projection_and_car_funding(self):
        sample = jamie()
        self.assertEqual([p.root_actual_id for p in sample.plans[1:]], ["current-review"] * 5)
        saved = sample.choices[0]
        reports = [evaluate(p)["planning"]["retirement"] for p in sample.plans]
        self.assertEqual([r["first_shortfall_date"].year - 1971 for r in reports], [86, 84, 83, 85, 84, 84])
        for result, extra in [(saved.result, 6000), (saved.compared_result, 10000)]:
            rows = result["planning"]["retirement"]["rows"]
            self.assertEqual([float(r["goals_today"]) for r in rows[:6]], [extra]*5 + [0])
        for r, cost in zip(reports[3:], (18000, 28000, 28000)):
            self.assertEqual([row["goals_today"] for row in r["rows"][:3]], [0, cost, 0])
        self.assertEqual(reports[4]["rows"][1]["spending_sources"]["other_funds"], 0)
        fixed = reports[5]["rows"][1]
        self.assertEqual(round(fixed["spending_sources"]["other_funds"] / fixed["spending_price_factor"]), 38500)

    def test_first_home_gift_comparison_and_decision(self):
        path = "/api/clients/nora-ellis-demo"
        before = self.api.get(path).json()["client"]
        self.assertEqual(before["choices"], [])
        actual, small, large = before["plans"]
        self.assertEqual([p["root_actual_id"] for p in (small, large)], [actual["id"]] * 2)
        self.assertEqual(before["cases"][0]["status"], "Awaiting decision")
        response = self.api.post(path + "/selection?case_id=first-home", json={
            "plan_id": "gift-30k", "compared_id": "gift-120k", "revision": before["revision"],
            "rationale": "Help with the deposit and cover 25 years of living costs."})
        self.assertEqual(response.status_code, 200, response.text[:160])
        after = self.api.get(path).json()["client"]
        self.assertEqual(after["plans"], before["plans"])
        self.assertEqual(after["cases"][0]["status"], "In progress")
        choice, = after["choices"]
        self.assertEqual(choice["client_question"], before["meetings"][0]["client_question"])
        low, high = [choice[key]["planning"]["retirement"] for key in ("result", "compared_result")]
        for report, amount in [(low, 30000), (high, 120000)]:
            self.assertEqual([row["goals_today"] for row in report["rows"]], [amount] + [0] * 24)
            self.assertEqual([row["base_budget_today"] for row in report["rows"]], [48000] * 25)
        self.assertIsNone(low["first_shortfall_date"])
        self.assertEqual(low["closing_capital"], 45487.21)
        self.assertEqual(high["first_shortfall_date"], "2049-12-16")
        self.assertEqual(high["closing_capital"], 0)
        # The comparison displays the first gap in file-date dollars.
        year_23 = high["rows"][22]
        self.assertEqual(round(year_23["gap"] / year_23["spending_price_factor"]), 657)
        self.assertEqual(round(low["rows"][22]["super_closing_today"]), 137024)

    def select(self, keep=False):
        response = self.api.post(self.path + "/selection?case_id=car", json={
            "plan_id": "current-review" if keep else "car-18000", "revision": 1,
            "compared_id": "car-28000", "keep_current": keep, "rationale": "Fictional comparison."})
        self.assertEqual(response.status_code, 200, response.text[:160])
        return self.client()

    def test_record_decision_and_close_with_follow_ups(self):
        def finish(revision, **changes):
            return self.api.put(self.path + "/cases/car", json={"revision": revision,
                "details": {"title": "Car replacement", "status": "Completed"}, **changes})
        self.assertEqual(finish(1).status_code, 422)
        client = self.select()
        self.assertEqual({c["id"]:c["status"] for c in client["cases"]},
                         {"car":"In progress", "travel":"Completed"})
        self.assertEqual(finish(2).status_code, 422)
        self.assertEqual(finish(2, completed_follow_ups=["car-review"],
                                next_steps=[{"text": "Check price", "done": False}]).status_code, 422)
        self.assertEqual(finish(2, completed_follow_ups=["car-review"]).status_code, 200)
        self.assertEqual(self.client()["cases"][0]["status"], "Completed")

    def test_keep_current_keeps_alternative_question(self):
        client = self.select(keep=True)
        self.assertTrue(client["choices"][-1]["kept_current"])
        self.assertEqual(client["choices"][-1]["client_question"], client["meetings"][0]["client_question"])
        self.assertIn(client["choices"][-1]["plan"]["id"], client["cases"][0]["file_ids"])

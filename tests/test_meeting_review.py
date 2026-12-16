from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError

from backend.bootstrap import initialise
from backend.clients.repository import read, update_client
from backend.core import database
from backend.domain.models import AdviceCase, SpeechTurn
from backend.meetings import review, routes
from backend.meetings.ai_routes import Recording


class MeetingReviewTests(TestCase):
    cid = "retirement-outlook-demo"
    mid = "retirement-travel-review"

    def setUp(self):
        self.enterContext(patch.object(database, "DATA", Path(self.enterContext(TemporaryDirectory()))))
        initialise()
        def seed(client):
            new = client.model_copy(deep=True)
            new.cases = [AdviceCase(title="Retirement", meeting_ids=[self.mid],
                                   file_ids=["current-review", "five-year-travel"])]
            new.meetings[0].transcript = [
                SpeechTurn(speaker="A", role="Adviser", text="My savings account balance is $300."),
                SpeechTurn(speaker="B", role="Client", text="My savings account balance is now $20,000."),
                SpeechTurn(speaker="C", role="Other", text="I want to retire at 45."),
                SpeechTurn(speaker="B", role="Client", text="I want to retire at 65."),
                SpeechTurn(speaker="B", role="Client", text="Allow $10,000 per year for travel for the first five years."),
                SpeechTurn(speaker="B", role="Client", text="Compare $6,000 per year for travel for the first five years."),
            ]
            return new
        self.client = update_client(self.cid, seed)
        self.scope = dict(source_id="current-review", source_version=1, revision=self.client.revision)
        self.analysis = review.analysis(self.cid, self.mid, "current-review")
        self.choices = [dict(key=s["key"], title="Option "+str(i)) for i,s in enumerate(self.analysis["suggestions"])]

    def test_explicit_client_turns_and_log(self):
        self.assertEqual(self.analysis["age"], 65)
        self.assertEqual(self.analysis["age_turn"], 4)
        self.assertEqual([s["turn"] for s in self.analysis["suggestions"]], [5, 6])
        self.assertEqual([s["turn"] for s in self.analysis["changes"]], [2])
        entry = next(m for m in routes.all_meetings("travel",1,25)["items"] if m["id"] == self.mid)
        self.assertEqual((entry["turns"], entry["plans"],entry["recording"]), (6,1,False))

    def test_spoken_balance_requires_explicit_account_and_amount(self):
        note = self.client.meetings[0]
        note.transcript[1].text = "We have $32,000 in our savings account."
        change, = review.analyse(note, self.client.plans[0])["changes"]
        self.assertEqual((change["proposed"], change["turn"]), (32000, 2))
        for text in ["Do we have $32,000 in our savings account?", "We have $32,000 in our other account.",
                     "We have about $32,000 in our savings account.", "We have $32,000 in our savings account if it clears."]:
            note.transcript[1].text = text
            self.assertFalse(review.analyse(note, self.client.plans[0])["changes"])

    def test_cash_updates_rechecked_and_versioned(self):
        record = self.analysis["changes"][0]["record"]
        change = review.ApplyFacts(**self.scope, records=[record])
        with self.assertRaises(HTTPException):
            review.apply_facts(self.cid, self.mid, change.model_copy(update={"records":["unrelated"]}))
        result = review.apply_facts(self.cid, self.mid, change)["client"]
        self.assertEqual(result.plans[0].version, 2)
        self.assertEqual(next(r.amount for r in result.plans[0].records if r.id == record), 20000)
        self.assertEqual(result.plans[1:], self.client.plans[1:])
        with self.assertRaises(HTTPException):
            review.apply_facts(self.cid, self.mid, change)

    def test_uncertain_and_conflicting_amounts_not_applied(self):
        note = self.client.meetings[0]
        for line in ["If my savings account balance is $11,000, what then?", "Maybe $11,000."]:
            note.transcript[1].text = line
            self.assertEqual(review.analyse(note, self.client.plans[0])["changes"], [])
        note.transcript[1].text = "My savings account has $10,000."
        note.transcript.append(SpeechTurn(speaker="B", role="Client", text="My savings account has $12,000."))
        data = review.analyse(note,self.client.plans[0])
        self.assertFalse(data["changes"])
        self.assertTrue(data["warnings"])

    def test_independent_plans_with_evidence_and_no_double_count(self):
        req = review.MakePlans(**{**self.scope,"source_id":"five-year-travel"}, selections=self.choices)
        result = review.make_plans(self.cid,self.mid,req)["client"]
        self.assertEqual(result.plans[:3], self.client.plans)
        for i, plan in enumerate(result.plans[-2:]):
            self.assertEqual(plan.copied_from, "five-year-travel")
            self.assertEqual(plan.meeting_id, self.mid)
            self.assertIn(plan.id, result.cases[0].file_ids)
            self.assertEqual(plan.meeting_basis.quotes[0], self.client.meetings[0].transcript[4+i].text)
            self.assertEqual(len(plan.planning.retirement.goals),1)
            self.assertEqual(plan.planning.retirement.goals[0].annual_amount, [10000,6000][i])
        with self.assertRaises(HTTPException):
            review.make_plans(self.cid,self.mid,req)

    def test_batch_is_atomic_and_case_scoped(self):
        req = review.MakePlans(**self.scope, selections=self.choices)
        with self.assertRaises(HTTPException):
            review.make_plans(self.cid,self.mid,req.model_copy(update={"source_id":"travel-budget"}))
        req.selections[1].key = "unknown"
        with self.assertRaises(HTTPException):
            review.make_plans(self.cid,self.mid,req)
        with database.transaction() as db:
            self.assertEqual(read(db,self.cid),self.client)

    def test_speaker_limits(self):
        with self.assertRaises(ValidationError):
            Recording(audio_id="0"*32, speaker_count=9)
        self.assertEqual(Recording(audio_id="0"*32, speaker_count=3).speaker_count,3)

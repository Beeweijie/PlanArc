from pathlib import Path
import json
import os
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from types import SimpleNamespace

from fastapi import HTTPException
from backend.bootstrap import initialise
from backend.clients.repository import read, persist
from backend.core import database
from backend.domain.models import SpeechTurn
from backend.meetings import ai_routes, assistant, codex_cli
from backend.meetings.drafts import Scope, build
from backend.meetings.speech import recording


class AssistantTests(TestCase):
    def setUp(self):
        root=Path(self.enterContext(TemporaryDirectory()))
        self.enterContext(patch.object(database,"DATA",root))
        initialise()
        self.cid="retirement-outlook-demo"
        self.turns=[dict(role="Adviser",turn=1,text="Try $200,000 a year on travel for the first ten years."),
                    dict(role="Client",turn=2,text="I want to retire at 65. Travel costs an extra $10,000 per year for the first five years."),
                    dict(role="Client",turn=3,text="I want to spend $2,000 a year on education for the first three years.")]
        self.meeting={"turns":self.turns}
        with database.transaction(write=True) as db:
            client=read(db,self.cid)
            new=client.model_copy(deep=True)
            self.mid=new.meetings[0].id
            new.meetings[0].transcript=[SpeechTurn(speaker=t["role"],role=t["role"],text=t["text"]) for t in self.turns]
            self.saved=persist(db,client,new)
        self.scope=Scope(actual_id="current-review",actual_version=self.saved.plans[0].version,revision=self.saved.revision)
        self.draft=assistant.local_proposal(self.meeting)

    def test_codex_requires_consent_and_only_gets_reviewed_turns(self):
        request = ai_routes.RequestDraft(mode="codex", scope=self.scope)
        with patch.object(assistant, "ask_codex", return_value=self.draft) as call:
            with self.assertRaises(HTTPException) as blocked:
                ai_routes.assistant(self.cid, self.mid, request)
            self.assertEqual(blocked.exception.status_code, 422)
            call.assert_not_called()
            request.consent = True
            result = ai_routes.assistant(self.cid, self.mid, request)
            call.assert_called_once_with({"years": self.saved.plans[0].planning.retirement.years,
                                          "turns": self.turns})
        self.assertEqual(result["preview"]["first_budget"], 52500)
        with database.transaction() as db:
            self.assertEqual(read(db, self.cid), self.saved)

    def test_cli_uses_stdin_without_api_keys_and_rejects_bad_results(self):
        with patch.object(codex_cli, "executable", return_value="codex"), \
                patch.dict(os.environ, OPENAI_API_KEY="unused", CODEX_API_KEY="unused"), \
                patch.object(codex_cli.subprocess, "run") as run:
            run.return_value = SimpleNamespace(returncode=0, stdout=self.draft.model_dump_json().encode())
            self.assertEqual(codex_cli.ask_codex(self.meeting), self.draft)
            args, options = run.call_args
            self.assertIn("--ephemeral", args[0])
            self.assertNotIn(self.turns[0]["text"], " ".join(args[0]))
            self.assertIn(self.turns[0]["text"], options["input"].decode())
            for key in ("OPENAI_API_KEY", "CODEX_API_KEY", "FOLIO_DATA"):
                self.assertNotIn(key, options["env"])
            run.return_value.stdout = b"invalid response"
            with self.assertRaisesRegex(ValueError, "invalid draft"):
                codex_cli.ask_codex(self.meeting)
            run.side_effect = codex_cli.subprocess.TimeoutExpired("codex", 110)
            with self.assertRaisesRegex(ValueError, "timed out"):
                codex_cli.ask_codex(self.meeting)

    def test_stdio_two_goals_no_automatic_save(self):
        result=assistant.propose(self.cid,self.mid,self.scope,"local")
        self.assertEqual(result["preview"]["first_budget"],52500)
        self.assertEqual([g["evidence"] for g in result["proposal"]["goals"]],[2,3])
        with database.transaction() as db:
            self.assertEqual(read(db,self.cid),self.saved)

    def test_client_evidence_and_version_required(self):
        for update in [{"age_evidence":1},{"age_evidence":99}]:
            with self.assertRaises(HTTPException):
                build(self.saved,self.mid,self.scope,self.draft.model_copy(update=update))
        for scope in [{"revision":0},{"actual_id":"five-year-travel"},{"actual_version":0}]:
            with self.assertRaises(HTTPException):
                build(self.saved,self.mid,self.scope.model_copy(update=scope),self.draft)

    def test_plan_source_via_local_mcp_and_approval(self):
        parent = self.saved.plans[1]
        scope = Scope(source_id=parent.id, source_version=parent.version, revision=self.saved.revision)
        result = assistant.propose(self.cid, self.mid, scope, "local")
        self.assertEqual(result["preview"]["first_budget"], 64000)
        request = ai_routes.Reviewed(scope=scope, proposal=result["proposal"], confirmed=True)
        client = ai_routes.approve(self.cid, self.mid, request)["workspace"]["client"]
        self.assertEqual(client.plans[1], parent)
        self.assertEqual(client.plans[-1].copied_from, parent.id)
        self.assertEqual(client.plans[-1].copied_version, parent.version)
        self.assertEqual(client.plans[-1].meeting_id, self.mid)

    def test_only_approved_once_and_actual_untouched(self):
        req=ai_routes.Reviewed(scope=self.scope,proposal=self.draft)
        with self.assertRaises(HTTPException):
            ai_routes.approve(self.cid,self.mid,req)
        req.confirmed=True
        after=ai_routes.approve(self.cid,self.mid,req)["workspace"]["client"]
        self.assertEqual(self.saved.plans[0],after.plans[0])
        self.assertEqual(self.saved.meetings,after.meetings)
        self.assertEqual(after.plans[-1].meeting_basis.quotes,[self.turns[1]["text"],self.turns[2]["text"]])
        self.assertEqual(after.plans[-1].meeting_id,self.mid)
        with self.assertRaises(HTTPException) as replay:
            ai_routes.approve(self.cid,self.mid,req)
        self.assertEqual(replay.exception.status_code,409)

    def test_missing_and_outside_horizon_block(self):
        for years in (None,55):
            self.draft.goals[0].duration=years
            plan,data=build(self.saved,self.mid,self.scope,self.draft)
            self.assertIsNone(plan)
            self.assertTrue(data["issues"])

    def test_no_external_transfer_without_consent(self):
        req=ai_routes.RequestDraft(scope=self.scope,mode="openai")
        with patch.object(ai_routes,"propose") as run, self.assertRaises(HTTPException):
            ai_routes.assistant(self.cid,self.mid,req)
        run.assert_not_called()

    def test_model_function_schema_and_mocked_response(self):
        response={"output":[{"type":"function_call","name":"draft_plan",
                  "arguments":json.dumps({"proposal":self.draft.model_dump()})}]}
        with patch.dict(os.environ,{"OPENAI_API_KEY":"test"}),patch.object(assistant.httpx,"post") as post:
            post.return_value=SimpleNamespace(status_code=200,json=lambda:response)
            result=assistant.propose(self.cid,self.mid,self.scope,"openai")
            sent=post.call_args.kwargs["json"]
            self.assertFalse(sent["store"])
            self.assertIn("proposal",sent["tools"][0]["parameters"]["properties"])
            self.assertNotIn(self.saved.name,sent["input"])
            self.assertEqual(result["preview"]["first_budget"],52500)

    def test_unlinked_audio_is_not_read(self):
        with self.assertRaises(HTTPException):
            recording(self.cid,self.mid,"a"*32)

    def test_monthly_surplus_is_a_shared_limit(self):
        self.draft.allocation_evidence=2
        self.draft.invest=1100
        self.draft.mortgage=900
        plan,preview=build(self.saved,self.mid,self.scope,self.draft)
        self.assertIsNone(plan)
        self.assertIn("surplus",preview["issues"][0])

    def test_totals_and_uncertain_amounts_are_not_added(self):
        for sentence in ["My total budget including travel is $50,000 a year for the first five years.",
                         "I might spend $20,000 annually on travel for the first five years.",
                         "I currently spend $8,000 per year on travel."]:
            proposal=assistant.local_proposal({"turns":[dict(turn=1,role="Client",text=sentence)]})
            self.assertEqual(proposal.goals,[])
            self.assertIn("turn 1",proposal.follow_up)
        for amount,expected in [("$10 thousand",10000),("$6k",6000),("$6,00",None),("$6,000 to 10,000",None)]:
            text=f"I want {amount} extra per year for travel for the first five years."
            proposal=assistant.local_proposal({"turns":[dict(turn=1,role="Client",text=text)]})
            self.assertEqual(proposal.goals[0].annual_amount,expected)

    def test_conflicting_monthly_amounts_need_review(self):
        lines=[dict(turn=i,role="Client",text=f"Pay an extra ${v} monthly towards the mortgage.")
               for i,v in enumerate((300,400),1)]
        with patch.object(assistant,"match_intents",return_value=[("Mortgage",.9)]*2):
            proposal=assistant.local_proposal({"turns":lines},semantic=True)
        self.assertEqual(proposal.mortgage,0)
        self.assertIn("conflicting",proposal.follow_up)

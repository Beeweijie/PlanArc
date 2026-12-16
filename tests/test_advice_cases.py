from datetime import date, datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError

from backend.bootstrap import initialise
from backend.clients import routes as clients
from backend.clients.cases import CaseChange, save_case
from backend.clients.workspace import payload
from backend.core import database
from backend.domain.models import AdviceCase, Note, Scenario
from backend.financial_files import routes as files
from backend.meetings.routes import create_meeting


class AdviceCases(TestCase):
    cid = "retirement-outlook-demo"

    def setUp(self):
        root = self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(database, "DATA", Path(root)))
        initialise()

    def current(self):
        return clients.get_client(self.cid)["client"]

    def change(self, target=None, **values):
        change = CaseChange(revision=self.current().revision, **values)
        return save_case(self.cid, change, target)["client"]

    def test_creation_time_is_set_once_by_server(self):
        start = datetime.now(timezone.utc)
        first = self.change(details={"title": "First", "created_at": "2000-01-01T00:00:00Z"}).cases[0]
        self.assertLessEqual(start, first.created_at)
        self.assertLessEqual(first.created_at, datetime.now(timezone.utc))
        self.assertEqual(first.updated_at, first.created_at)
        self.assertEqual(first.status, "In progress")
        second = self.change(details={"title": "Second"}).cases[0]
        self.change(first.id, details={"title": "Updated", "status": "Completed",
                                       "created_at": "2099-12-31T12:00:00Z"})
        self.change(first.id, file_ids=["current-review"])
        cases = self.current().cases
        self.assertEqual([c.id for c in cases], [second.id, first.id])
        self.assertEqual(cases[1].created_at, first.created_at)
        self.assertEqual(cases[1].status, "Completed")

    def test_last_updated_tracks_only_changes_to_case_and_linked_records(self):
        first = self.change(details={"title":"Travel"}, file_ids=["current-review"],
                            meeting_ids=["retirement-travel-review"]).cases[0]
        second = self.change(details={"title":"Annual"}, file_ids=["current-review"]).cases[0]
        self.change(first.id, adviser_notes="")
        self.assertEqual(self.current().cases, [second, first])
        with patch("backend.clients.repository.datetime") as clock:
            stamp = datetime(2030, 1, 1, tzinfo=timezone.utc)
            clock.now.return_value = stamp
            updated = self.change(first.id, adviser_notes="Update spending")
            self.assertEqual(updated.cases[1].updated_at, stamp)
            self.assertEqual(updated.cases[0], second)
            clock.now.return_value = stamp.replace(day=2)
            updated.meetings[0].body = "Reviewed spending"
            clients.save_file(self.cid, updated)
            self.assertEqual(self.current().cases[1].updated_at, stamp.replace(day=2))
            self.assertEqual(self.current().cases[0], second)
            clock.now.return_value = stamp.replace(day=3)
            actual = next(f for f in self.current().plans if f.id == "current-review")
            actual.name = "Revised"
            files.save_financial_file(self.cid, actual.id, actual)
            cases = self.current().cases
            self.assertEqual([c.updated_at for c in cases], [stamp.replace(day=3)] * 2)
            self.assertEqual([c.created_at for c in cases], [second.created_at, first.created_at])
            clock.now.return_value = stamp.replace(day=4)
            self.change(first.id, meeting_ids=["retirement-travel-review"], remove=True)
            self.assertEqual(self.current().cases[1].updated_at, stamp.replace(day=4))

    def test_cases_sorted_by_instant_then_undated_in_original_order(self):
        client = self.current()
        client.cases = [
            AdviceCase(title="Legacy B"),
            AdviceCase(title="Earlier", created_at="2026-12-14T11:00:00+11:00"),
            AdviceCase(title="Legacy A"),
            AdviceCase(title="Later", created_at="2026-12-14T01:00:00Z"),
        ]
        cases = payload(client)["client"].cases
        self.assertEqual([c.title for c in cases], ["Later", "Earlier", "Legacy B", "Legacy A"])
        self.assertIsNone(cases[-1].created_at)

    def test_original_records_are_not_duplicated_and_actual_can_be_shared(self):
        before = self.current()
        self.assertEqual(before.cases, [])
        first = self.change(details={"title":"Retirement"}, file_ids=["current-review", "five-year-travel"],
                            meeting_ids=["retirement-travel-review"]).cases[0]
        second = self.change(details={"title":"Review"}, file_ids=["current-review"]).cases[0]
        for invalid in ({"file_ids":["travel-budget", "five-year-travel"]},
                        {"meeting_ids":["retirement-travel-review"]}):
            with self.assertRaises(HTTPException) as conflict:
                self.change(second.id, **invalid)
            self.assertEqual(conflict.exception.status_code, 409)
        self.assertEqual(self.current().cases[0], second)
        self.change(first.id, file_ids=["current-review", "five-year-travel"], remove=True)
        after = self.change(second.id, file_ids=["five-year-travel", "five-year-travel"])
        self.assertEqual(after.cases[0].file_ids, ["current-review", "five-year-travel"])
        self.assertFalse(after.cases[1].file_ids)
        self.assertEqual((after.plans, after.meetings), (before.plans, before.meetings))

    def test_client_and_revision_boundaries(self):
        before = self.current()
        with self.assertRaises(ValidationError):
            self.change(details={"title":"  "})
        for invalid in ({"file_ids":["mortgage-first"]}, {"meeting_ids":["review"]}):
            with self.assertRaises(HTTPException) as invalid_item:
                self.change(details={"title":"Invalid item"}, **invalid)
            self.assertEqual(invalid_item.exception.status_code, 422)
        self.assertEqual(before, self.current())
        case = self.change(details={"title":"Retirement"}).cases[0]
        with self.assertRaises(HTTPException) as stale:
            save_case(self.cid, CaseChange(revision=before.revision, file_ids=["current-review"]),case.id)
        self.assertEqual(stale.exception.status_code,409)
        with self.assertRaises(HTTPException):
            self.change("missing", file_ids=["current-review"])
        updated = self.change(case.id, details={"title":"Travel", "status":"Completed", "objective":"Budget"})
        self.assertEqual(updated.cases[0].status, "Completed")
        # Older workspaces may omit cases when saving transcripts.
        updated.cases = []
        clients.save_file(self.cid, updated)
        self.assertEqual(self.current().cases[0].objective, "Budget")

    def test_case_work_survives_other_edits_without_recording_a_decision(self):
        first = self.change(details={"title":"Travel", "adviser":"Emma Brooks",
                                     "status":"Awaiting decision"}).cases[0]
        second = self.change(details={"title":"Review"}).cases[0]
        self.change(first.id, next_steps=[{"text":"Check income", "done":True}],
                    recommendation="  Discuss both budgets.  ")
        self.change(first.id, details={"title":"Travel plans"})
        self.change(first.id, file_ids=["current-review"])
        client = self.current()
        other, case = client.cases
        self.assertEqual(second, other)
        self.assertEqual((case.adviser, case.status), ("Emma Brooks", "Awaiting decision"))
        self.assertEqual(case.recommendation, "Discuss both budgets.")
        self.assertTrue(case.next_steps[0].done)
        self.assertEqual(case.next_steps[0].text, "Check income")
        self.assertEqual(client.choices, [])
        with self.assertRaises(ValidationError):
            self.change(first.id, next_steps=[{"text":"  "}])
        with self.assertRaises(ValidationError):
            self.change(first.id, recommendation="x"*4001)
        self.change(first.id, next_steps=[], recommendation="")
        self.assertEqual(self.current().cases[1].next_steps, [])
        self.assertFalse(self.current().cases[1].recommendation)

    def test_adviser_notes_are_private_to_one_case_and_distinct_from_the_summary(self):
        before = self.current()
        first = self.change(details={"title":"Travel", "status":"Awaiting decision"},
                            meeting_ids=["retirement-travel-review"]).cases[0]
        second = self.change(details={"title":"Review"}).cases[0]
        note = "Follow up\n  Keep home unchanged. Confirm the budget."
        self.change(first.id, adviser_notes=note, details={"title":"Travel", "objective":"Travel at 65"})
        self.change(first.id, recommendation="Review the figures.")
        client = self.current()
        self.assertEqual(client.cases[0], second)
        self.assertEqual(client.cases[1].adviser_notes, note)
        self.assertEqual(client.cases[1].status, "Awaiting decision")
        self.assertEqual(client.meetings, before.meetings)
        self.assertEqual(client.internal_notes, before.internal_notes)
        with self.assertRaises(ValidationError):
            self.change(first.id, adviser_notes="x"*12001)
        self.change(first.id, adviser_notes="")
        saved = self.current().cases[1]
        self.assertEqual(saved.adviser_notes, "")
        self.assertEqual(saved.objective, "Travel at 65")
        self.assertEqual(saved.recommendation, "Review the figures.")

    def test_follow_up_is_case_scoped_and_reopens_on_change_or_removal(self):
        mid = "retirement-travel-review"
        case = self.change(details={"title":"Travel"}, meeting_ids=[mid]).cases[0]
        other = self.change(details={"title":"Other"}).cases[0]
        with self.assertRaises(HTTPException) as invalid:
            self.change(other.id, completed_follow_ups=[mid])
        self.assertEqual(invalid.exception.status_code, 422)
        client = self.change(case.id, completed_follow_ups=[mid])
        self.assertTrue(client.meetings[0].follow_up)
        client.meetings[0].body = "Edited notes"
        clients.save_file(self.cid, client)
        updated = self.current()
        self.assertEqual(updated.cases[1].completed_follow_ups, [mid])
        updated.meetings[0].follow_up = "Check timing"
        clients.save_file(self.cid, updated)
        self.assertFalse(self.current().cases[1].completed_follow_ups)
        self.change(case.id, completed_follow_ups=[mid])
        self.change(case.id, meeting_ids=[mid], remove=True)
        self.assertFalse(self.current().cases[1].completed_follow_ups)
        self.assertEqual(self.current().meetings[0].follow_up,"Check timing")

    def test_move_is_one_revision_and_keeps_the_original_data_and_other_memberships(self):
        files = ["current-review", "five-year-travel"]
        meetings = ["retirement-travel-review"]
        origin = self.change(details={"title":"From"}, file_ids=files, meeting_ids=meetings).cases[0]
        self.change(details={"title":"Shared"}, file_ids=["current-review"])
        self.change(details={"title":"To"})
        before = self.current()
        after = self.change(before.cases[0].id, move_from=origin.id, file_ids=files, meeting_ids=meetings)
        self.assertEqual(after.revision, before.revision + 1)
        self.assertEqual(after.cases[0].file_ids, files)
        self.assertEqual(after.cases[0].meeting_ids, meetings)
        self.assertEqual(after.cases[1].file_ids, ["current-review"])
        self.assertEqual(after.cases[2].file_ids, [])
        self.assertEqual(after.cases[2].meeting_ids, [])
        self.assertEqual(after.meetings, before.meetings)
        self.assertEqual(after.plans, before.plans)

    def test_invalid_move_does_not_partially_change_memberships_or_create_a_case(self):
        case = self.change(details={"title":"From"}, file_ids=["current-review"]).cases[0]
        before = self.current()
        with self.assertRaises(HTTPException):
            self.change(details={"title":"New"}, move_from=case.id,
                        file_ids=["current-review","five-year-travel"])
        with self.assertRaises(HTTPException):
            self.change(case.id, move_from=case.id, file_ids=["current-review"])
        self.assertEqual(self.current(), before)

    def test_recording_stays_with_notes_and_transcript(self):
        with database.transaction(write=True) as db:
            db.execute("INSERT INTO audio VALUES ('audio1',?,'audio/wav')", (self.cid,))
        note = Note(title="Travel", day=date.today(), audio_id="audio1", transcript_audio="audio1",
                    body="Notes", transcript=[{"role":"Client", "speaker":"A", "text":"Can I travel?"}])
        case = self.change(details={"title":"Travel"}).cases[0]
        create_meeting(self.cid, note, case.id)
        self.assertEqual(self.current().cases[0].meeting_ids, [note.id])
        updated = self.change(case.id, meeting_ids=[note.id], remove=True)
        self.assertFalse(updated.cases[0].meeting_ids)
        self.assertEqual(updated.meetings[0], note)
        with self.assertRaises(HTTPException):
            create_meeting(self.cid, Note(title="Other", day=date.today()), "unknown")
        self.assertEqual(self.current().meetings, updated.meetings)

    def test_scoped_file_creation_and_keep_current_decision(self):
        case = self.change(details={"title":"Travel"}, file_ids=["current-review"],
                           meeting_ids=["retirement-travel-review"]).cases[0]
        spec = files.NewFile(id="new-plan", name="Limited travel", kind="Plan", as_of=date.today(),
                             source_id="current-review", meeting_id="retirement-travel-review")
        files.create_financial_file(self.cid, spec)
        draft = Scenario(id="draft", name="Other", version=0, as_of=date.today())
        files.save_financial_file(self.cid, draft.id, draft, case.id)
        saved = self.current()
        self.assertEqual(saved.cases[0].file_ids, ["current-review","new-plan","draft"])
        with self.assertRaises(HTTPException):
            files.choose(self.cid, files.SelectPlan(plan_id="travel-budget", revision=saved.revision), case.id)
        selection = files.SelectPlan(plan_id="current-review", compared_id=spec.id,
                                     keep_current=True, revision=saved.revision)
        result = files.choose(self.cid, selection, case.id)["client"]
        self.assertIn(result.choices[0].plan.id, result.cases[0].file_ids)
        self.assertEqual(result.choices[0].compared_file.id, spec.id)

    def test_plan_inherits_source_only_on_creation_even_after_manual_move(self):
        first = self.change(details={"title":"Retirement"}, file_ids=["current-review"]).cases[0]
        second = self.change(details={"title":"Review"}).cases[0]
        spec = files.NewFile(id="from-actual", name="Draft", kind="Plan", as_of=date.today(),
                             source_id="current-review")
        created = files.create_financial_file(self.cid, spec)["client"]
        self.assertIn(spec.id, created.cases[1].file_ids)
        self.change(second.id, move_from=first.id, file_ids=[spec.id])
        draft = next(f for f in self.current().plans if f.id == spec.id)
        draft.name = "Moved"
        files.save_financial_file(self.cid, draft.id, draft)
        variant = spec.model_copy(update={"id":"child", "source_id":spec.id})
        result = files.create_financial_file(self.cid, variant)["client"]
        self.assertEqual(result.cases[0].file_ids, [spec.id, variant.id])
        self.assertEqual(result.cases[1].file_ids, ["current-review"])

    def test_shared_actual_needs_a_valid_choice_unless_meeting_sets_context(self):
        mid = "retirement-travel-review"
        first = self.change(details={"title":"A"}, file_ids=["current-review"], meeting_ids=[mid]).cases[0]
        second = self.change(details={"title":"B"}, file_ids=["current-review"]).cases[0]
        other = self.change(details={"title":"C"}).cases[0]
        before = self.current()
        spec = files.NewFile(id="shared-plan", name="Draft", kind="Plan", as_of=date.today(),
                             source_id="current-review")
        meeting_spec = spec.model_copy(update={"id":"from-meeting", "meeting_id":mid})
        for data, destination in [(spec, None), (spec, other.id), (meeting_spec, second.id)]:
            with self.assertRaises(HTTPException) as error:
                files.create_financial_file(self.cid, data, destination)
            self.assertEqual(error.exception.status_code, 409)
            self.assertEqual(self.current(), before)
        files.create_financial_file(self.cid, spec, second.id)
        after = files.create_financial_file(self.cid, meeting_spec)["client"]
        self.assertEqual({c.id:c.file_ids for c in after.cases}, {
            first.id:["current-review",meeting_spec.id], second.id:["current-review",spec.id], other.id:[]})

    def test_comparison_draft_inherits_actual_and_requires_shared_destination(self):
        first = self.change(details={"title":"A"}, file_ids=["current-review"]).cases[0]
        actual = next(f for f in self.current().plans if f.id == "current-review")
        draft = Scenario(id="copy", name="Copy", version=0, as_of=date.today(),
                         copied_from=actual.id, copied_version=actual.version)
        created = files.save_financial_file(self.cid, draft.id, draft)["client"]
        self.assertIn(draft.id, created.cases[0].file_ids)
        self.change(details={"title":"B"}, file_ids=[actual.id])
        before = self.current()
        draft = draft.model_copy(update={"id":"shared-copy", "version":0})
        with self.assertRaises(HTTPException):
            files.save_financial_file(self.cid, draft.id, draft.model_copy(deep=True))
        self.assertEqual(self.current(), before)
        result = files.save_financial_file(self.cid, draft.id, draft, first.id)["client"]
        self.assertIn(draft.id, result.cases[1].file_ids)
        self.assertNotIn(draft.id, result.cases[0].file_ids)

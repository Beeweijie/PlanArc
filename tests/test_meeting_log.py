import asyncio
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi import HTTPException
from backend.core import database
from backend.clients import routes as clients
from backend.meetings import routes as meetings
from backend import main
from backend.domain.models import Note


class MeetingLogTests(TestCase):
    def setUp(self):
        root = Path(self.enterContext(TemporaryDirectory()))
        self.enterContext(patch.object(database, "DATA", root))
        async def initialise():
            async with main.lifespan(main.app):
                pass
        asyncio.run(initialise())

    def test_existing_and_new_meetings_keep_their_own_client(self):
        self.assertEqual(meetings.all_meetings("chen review", 1, 25)["total"], 1)
        owner = clients.create_client(clients.NewClient(name="Alex Chen", email="alex@example.test"))["client"]
        note = Note(id="review", title="Pension check", day="2027-04-01", body="Discuss the retirement date.")
        meetings.create_meeting(owner.id, note)
        saved = meetings.create_meeting(owner.id, note)["client"]
        self.assertEqual(len(saved.meetings), 1)
        self.assertEqual(meetings.all_meetings("alex", 1, 1)["items"][0]["client_id"], owner.id)
        self.assertEqual(meetings.all_meetings("alex", 2, 1)["items"][0]["client_id"], "alex-chen")
        saved.meetings[0].title = "Annual follow-up"
        clients.save_file(owner.id, saved)
        self.assertEqual(meetings.all_meetings("pension check", 1, 25)["total"], 0)
        self.assertEqual(meetings.all_meetings("follow-up", 1, 25)["items"][0]["email"], "alex@example.test")
        with self.assertRaises(HTTPException) as conflict:
            meetings.create_meeting(owner.id, note)
        self.assertEqual(conflict.exception.status_code, 409)

    def test_cannot_attach_another_clients_audio(self):
        with closing(database.connection()) as db, db:
            db.execute("INSERT INTO audio VALUES ('recording','alex-chen','audio/wav')")
        note = Note(title="Consultation", day="2026-12-10", audio_id="recording")
        with self.assertRaises(HTTPException) as invalid:
            meetings.create_meeting("taylor-retirement-demo", note)
        self.assertEqual(invalid.exception.status_code, 422)
        self.assertEqual(meetings.all_meetings("Consultation", 1, 25)["total"], 0)

import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi import HTTPException

from backend.bootstrap import initialise
from backend.clients import routes as clients
from backend.clients.repository import find_file
from backend.clients.routes import get_client, save_file
from backend.core import database
from backend.financial_files import routes as files
from backend.samples.retirement import retirement_outlook_example


class StorageBoundaryTests(TestCase):
    def setUp(self):
        root = Path(self.enterContext(TemporaryDirectory()))
        self.enterContext(patch.object(database, "DATA", root))

    def test_legacy_database_can_start_twice_without_rewriting_documents(self):
        old = json.dumps({"id": "old", "name": "Legacy", "plans": [{"id": "p", "name": "Old plan"}],
                          "records": [{"id":"cash", "kind":"Cash", "name":"Bank", "amount":2500, "as_of":"2026-12-01"}]})
        with database.transaction(write=True) as db:
            db.execute("CREATE TABLE clients(id TEXT PRIMARY KEY, rev INTEGER, doc TEXT)")
            db.execute("INSERT INTO clients VALUES('old',1,?)", (old,))
        initialise()
        initialise()
        self.assertEqual(find_file("old", "p").records[0].amount, 2500)
        self.assertEqual(find_file("old", "recorded-position").kind, "Actual")
        with database.transaction() as db:
            self.assertEqual(db.execute("SELECT doc FROM clients WHERE id='old'").fetchone()[0], old)
            self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], 3)
            self.assertEqual(db.execute("SELECT count(*) FROM client_directory WHERE id='old'").fetchone()[0], 1)

    def test_v1_directory_upgrade_preserves_contacts_and_replaces_sync_triggers(self):
        raw = json.dumps({"id":"old", "name":"Leon Li"})
        with database.transaction(write=True) as db:
            db.execute("CREATE TABLE clients(id TEXT PRIMARY KEY, rev INTEGER, doc TEXT)")
            db.execute("CREATE TABLE revisions(client TEXT, rev INTEGER, doc TEXT, PRIMARY KEY(client,rev))")
            db.execute("INSERT INTO clients VALUES('old',1,?)", (raw,))
            db.execute("""CREATE TABLE client_directory(id TEXT PRIMARY KEY, name TEXT, phone TEXT, email TEXT,
                       favourite INTEGER DEFAULT 0, version INTEGER DEFAULT 1)""")
            db.execute("INSERT INTO client_directory VALUES('old','Leon Li','','',1,7)")
            db.execute("CREATE TABLE client_groups(client_id TEXT, label TEXT, PRIMARY KEY(client_id, label))")
            db.execute("INSERT INTO client_groups VALUES('old','Annual')")
            db.execute("CREATE TRIGGER directory_update AFTER UPDATE OF doc ON clients BEGIN SELECT 1; END")
            db.execute("CREATE TRIGGER directory_insert AFTER INSERT ON clients BEGIN SELECT 1; END")
            db.execute("PRAGMA user_version = 1")
        initialise()
        initialise()
        current = clients.directory_summary("old")["current"]
        self.assertEqual((current["favourite"], current["groups"], current["version"]), (True, ["Annual"], 7))
        updated = clients.edit_contact("old", clients.DirectoryEdit(name="Leon Li", preferred_name="Leo", version=7))
        self.assertEqual((updated["preferred_name"], updated["version"]), ("Leo", 8))
        new = clients.create_client(clients.NewClient(name="New", preferred_name="Lee"))["client"]
        self.assertEqual(clients.directory_summary(new.id)["current"]["preferred_name"], "Lee")
        with database.transaction() as db:
            self.assertEqual(db.execute("SELECT doc FROM revisions WHERE client='old'").fetchone()[0], raw)

    def test_v2_names_are_backfilled_once_without_changing_display_or_history(self):
        initialise()
        old = {"id": "legacy", "name": "Jamie Parker (Retirement Demo)", "file_schema_version": 1,
               "plans": [{"name": "Review", "id": "p"}], "preferred_name": "Jay"}
        raw = json.dumps(old)
        with database.transaction(write=True) as db:
            db.execute("INSERT INTO clients VALUES('legacy',2,?)", (raw,))
            db.execute("INSERT INTO revisions VALUES('legacy',1,?)", (raw,))
            db.execute("PRAGMA user_version = 2")
        initialise()
        initialise()
        with database.transaction() as db:
            doc = db.execute("SELECT doc FROM clients WHERE id='legacy'").fetchone()[0]
            self.assertEqual(json.loads(doc), dict(old, first_name="Jamie", last_name="Parker"))
            self.assertEqual(db.execute("SELECT doc FROM revisions WHERE client='legacy'").fetchone()[0], raw)
        self.assertEqual(clients.directory_summary("legacy")["current"]["name"], old["name"])
        self.assertEqual(clients.contact_details("legacy")["contact"]["last_name"], "Parker")

    def test_original_travel_example_is_extended_once_without_overwriting_edits(self):
        initialise()
        legacy = retirement_outlook_example()
        legacy.plans = legacy.plans[:2]
        legacy.meetings = []
        with database.transaction(write=True) as db:
            db.execute("UPDATE clients SET doc=? WHERE id=?", (legacy.model_dump_json(),legacy.id))
        initialise()
        updated = get_client(legacy.id)["client"]
        self.assertEqual(updated.plans[:2], legacy.plans)
        self.assertEqual(updated.plans[2].id, "five-year-travel")
        self.assertEqual(updated.revision, 2)
        initialise()
        self.assertEqual(get_client(legacy.id)["client"].revision, 2)
        legacy.plans[0].name = "My own review"
        with database.transaction(write=True) as db:
            db.execute("UPDATE clients SET rev=1,doc=? WHERE id=?", (legacy.model_dump_json(),legacy.id))
        initialise()
        self.assertEqual(get_client(legacy.id)["client"].plans,legacy.plans)

    def test_selection_checks_for_a_write_during_forecast(self):
        initialise()
        client = get_client("alex-chen")["client"]
        plan = next(f for f in client.plans if f.kind == "Plan")

        def intervening_save(selected):
            updated = selected.model_copy(update={"name":"Updated during forecast"})
            files.save_financial_file(client.id, updated.id, updated)
            return {}

        with patch.object(files, "evaluate", side_effect=intervening_save), self.assertRaises(HTTPException) as conflict:
            files.choose(client.id, files.SelectPlan(plan_id=plan.id, revision=client.revision))
        self.assertEqual(conflict.exception.status_code, 409)
        after = get_client(client.id)["client"]
        self.assertEqual(after.choices, client.choices)
        self.assertEqual(after.revision, client.revision + 1)
        self.assertEqual(find_file(client.id, plan.id).name, "Updated during forecast")

    def test_edit_meeting_rejects_foreign_recording_and_preserves_revision(self):
        initialise()
        client = get_client("alex-chen")["client"]
        with database.transaction(write=True) as db:
            db.execute("INSERT INTO audio VALUES('foreign','taylor-retirement-demo','audio/wav')")
        client.meetings[0].audio_id = "foreign"
        with self.assertRaises(HTTPException) as invalid:
            save_file(client.id, client)
        self.assertEqual(invalid.exception.status_code, 422)
        after = get_client(client.id)["client"]
        self.assertEqual(after.revision, client.revision)
        self.assertNotEqual(after.meetings[0].audio_id, "foreign")

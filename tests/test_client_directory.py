import json
from contextlib import closing
from datetime import date, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError
from backend.clients import directory
from backend.core import database
from backend.clients import routes as clients
from backend.domain.models import Note
from backend.financial_files.routes import create_financial_file
from backend.financial_files.schemas import NewFile


# ACMA reserves these mobile numbers and (03) 5550 xxxx for fictional use.
class DirectoryTests(TestCase):
    def setUp(self):
        root = self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(database, "DATA", Path(root)))
        with closing(database.connection()) as db, db:
            db.execute("CREATE TABLE clients(id TEXT PRIMARY KEY,rev INTEGER,doc TEXT)")
            db.execute("CREATE TABLE revisions(client TEXT,rev INTEGER,doc TEXT,PRIMARY KEY(client,rev))")
            db.execute("INSERT INTO clients VALUES('old',1,?)",
                       (json.dumps({"id":"old", "name":"Zoë Li", "records":[], "plans":[]}),))
            directory.setup(db)

    def test_legacy_contact_edit_group_star_and_stale_write(self):
        contact = clients.directory_summary("old")["current"]
        self.assertEqual(contact["phone"], "")
        change = clients.DirectoryEdit(name="Zoë Li", phone="+61 491 570 006", email="Zoe@example.test",
                                    groups=["Annual review","annual REVIEW","Retirement"], version=contact["version"])
        updated = clients.edit_contact("old", change)
        clients.set_favourite("old", clients.FavouriteSetting(favourite=True))
        self.assertEqual(clients.get_client("old")["client"].email, change.email)
        with self.assertRaises(HTTPException) as conflict:
            clients.edit_contact("old", change)
        self.assertEqual(conflict.exception.status_code, 409)
        self.assertEqual(updated["groups"], ["Annual review", "Retirement"])
        with closing(database.connection()) as db, db:
            directory.setup(db)
            matches = directory.search(db, "li zoe", "0491-570", "@EXAMPLE", True, "annual review", 1, 25)
            self.assertEqual(matches["items"][0]["id"], "old")
            self.assertEqual(directory.search(db, "zoe", "0491", "wrong", False, "", 1, 25)["total"], 0)
        clients.edit_contact("old", change.model_copy(update={"version":updated["version"], "groups":[]}))
        self.assertEqual(clients.directory_summary("old")["groups"], [])
        self.assertEqual(clients.directory_summary("old")["favourites"][0]["id"], "old")

    def test_individual_profile_round_trip_and_directory_projection(self):
        # Search across scripts using the family name and an accented preferred name.
        li, ming = "\u674e", "\u660e"
        new = clients.NewClient(
            name=f"{li} {ming}", title="Dr", preferred_name=" Léon ", date_of_birth="1980-01-21",
            gender="Non-binary", relationship_status="De facto", dependants=0, preferred_language="Mandarin",
            nationality="Australian", country_of_residence="Australia", alternative_phone="+61 491 571 266",
            preferred_contact_method="SMS", preferred_contact_time="Morning", preferred_meeting_method="Online",
            residential_address={"unit":" 8 ", "postcode":"0800"}, postal_address={"street":"PO Box 123"},
            employment_status="Full-time", occupation="Engineer", employer="Example", expected_retirement_age=65,
            assigned_adviser="Alex", client_status="Active", client_since="2021-11-10", referral_source="Website",
            next_review_date="2027-05-01", internal_notes="Adviser only", groups=["Review"])
        created = clients.create_client(new)["client"]
        details = clients.contact_details(created.id)
        self.assertEqual(details["contact"], new.model_dump(exclude={"groups"}))
        self.assertEqual(details["contact"]["residential_address"]["postcode"], "0800")
        self.assertNotIn("age", details["contact"])
        with database.transaction() as db:
            match = directory.search(db, f"leon {li}", "0491571", "", False, "Review", 1, 25)
        self.assertEqual(match["total"], 1)
        self.assertEqual(match["items"][0]["preferred_name"], "Léon")
        for key in ("date_of_birth", "internal_notes", "residential_address"):
            self.assertNotIn(key, match["items"][0])
        # A legacy workspace save only sends the original fields.
        legacy = created.model_dump(include={"name", "id", "revision"})
        clients.save_file(created.id, clients.Client(**legacy))
        self.assertEqual(clients.contact_details(created.id), details)

    def test_profile_only_change_is_versioned_and_clearing_is_explicit(self):
        first = clients.edit_contact("old", clients.DirectoryEdit(name="Zoë Li", version=1,
            date_of_birth="1990-02-03", postal_address={"postcode":"0012"}, groups=["Reviews"]))
        change = clients.DirectoryEdit(name="Zoë Li", version=first["version"], dependants=0)
        second = clients.edit_contact("old", change)
        self.assertEqual(second["version"], first["version"] + 1)
        with self.assertRaises(HTTPException) as conflict:
            clients.edit_contact("old", change)
        self.assertEqual(conflict.exception.status_code, 409)
        details = clients.contact_details("old")
        self.assertEqual(details["contact"]["postal_address"]["postcode"], "0012")
        self.assertEqual(details["groups"], ["Reviews"])
        clients.edit_contact("old", clients.DirectoryEdit(name="Zoë Li", version=second["version"],
                                                        postal_address=None, date_of_birth=None))
        details = clients.contact_details("old")
        self.assertIsNone(details["contact"]["postal_address"])
        self.assertIsNone(details["contact"]["date_of_birth"])
        self.assertEqual(details["contact"]["dependants"], 0)

    def test_separate_names_are_searchable_editable_and_allow_a_single_name(self):
        new = clients.NewClient(first_name="  Anne Marie ", last_name="Smith Jones ", preferred_name="Annie")
        c = clients.create_client(new)["client"]
        self.assertEqual(c.name, "Anne Marie Smith Jones")
        self.assertEqual(clients.contact_details(c.id)["contact"]["last_name"], "Smith Jones")
        with database.transaction() as db:
            for term in ["Jones", "Anne Marie", "Smith Annie", "Jones Anne"]:
                self.assertEqual(directory.search(db, term, "", "", False, "", 1, 25)["items"][0]["id"], c.id)
        renamed = clients.edit_contact(c.id, clients.DirectoryEdit(version=1, first_name="Anne", last_name="Ng"))
        self.assertEqual(renamed["name"], "Anne Ng")
        clients.edit_contact(c.id, clients.DirectoryEdit(version=renamed["version"], first_name="Anne", last_name=""))
        contact = clients.contact_details(c.id)["contact"]
        self.assertEqual((contact["name"], contact["first_name"], contact["last_name"]), ("Anne", "Anne", ""))
        with self.assertRaises(ValidationError):
            clients.NewClient(name="Previous Name", first_name="  ", last_name="Ng")

    def test_automatic_split_preserves_original_display_and_allows_correction(self):
        wang, xiaoming = "\u738b", "\u5c0f\u660e"
        ouyang, qing = "\u6b27\u9633", "\u6674"
        for name, first, last in [
            ("Jamie Parker (Retirement Demo)", "Jamie", "Parker"),
            ("Mary Anne van der Meer", "Mary Anne", "van der Meer"),
            ("O’Neill, Jean-Paul", "Jean-Paul", "O’Neill"),
            (wang + xiaoming, xiaoming, wang),
            (ouyang + qing, qing, ouyang),
            ("Cher", "Cher", ""),
        ]:
            with self.subTest(name=name):
                c = clients.create_client(clients.NewClient(name=name))["client"]
                self.assertEqual((c.name, c.first_name, c.last_name), (name, first, last))
                record = clients.contact_details(c.id)
                clients.edit_contact(c.id, clients.DirectoryEdit(**record["contact"], version=record["version"]))
                self.assertEqual(clients.contact_details(c.id), record)
        # Reassign a word without changing the display name.
        c = clients.create_client(clients.NewClient(name="Jo Smith Jones"))["client"]
        clients.edit_contact(c.id, clients.DirectoryEdit(version=1, first_name="Jo", last_name="Smith Jones"))
        details = clients.contact_details(c.id)
        self.assertEqual(details["contact"]["last_name"], "Smith Jones")
        self.assertEqual(details["version"], 2)

    def test_profile_defaults_and_historical_files(self):
        c = clients.create_client(clients.NewClient(name="Sam", date_of_birth="1985-05-27",
                                                   expected_retirement_age=65))["client"]
        actual = NewFile(id="actual", name="Review", kind="Actual", as_of="2025-05-26")
        saved = create_financial_file(c.id, actual)["client"]
        before = saved.plans[0]
        self.assertEqual(before.planning.retirement.date_of_birth, date(1985, 5, 27))
        self.assertEqual(before.planning.retirement.retirement_age, 65)
        saved.meetings.append(Note(id="review", title="Review", day=actual.as_of, retirement_age=60))
        clients.save_file(c.id, saved)
        clients.edit_contact(c.id, clients.DirectoryEdit(name="Sam", version=1,
                             date_of_birth="1984-05-27", expected_retirement_age=67))
        for fid, source, meeting, age in [("blank", None, None, 67), ("copy", "actual", None, 65),
                                          ("meeting", "actual", "review", 60)]:
            spec = NewFile(id=fid, name=fid, kind="Plan", as_of=actual.as_of, source_id=source, meeting_id=meeting)
            files = create_financial_file(c.id, spec)["client"].plans
            self.assertEqual(files[0], before)
            self.assertEqual(files[-1].planning.retirement.date_of_birth, date(1984, 5, 27))
            self.assertEqual(files[-1].planning.retirement.retirement_age, age)
        self.assertEqual(clients.contact_details(c.id)["files"][0]["date_of_birth"], date(1985, 5, 27))

    def test_only_name_required_and_invalid_optional_fields_rejected(self):
        wu = "\u5434"
        self.assertEqual(clients.NewClient(name=f" {wu} ").name, wu)
        for invalid in ({"name":"  "}, {"date_of_birth":date.today() + timedelta(days=1)},
                        {"date_of_birth":"2025-02-29"}, {"dependants":-1}, {"alternative_phone":"none"},
                        {"expected_retirement_age":121}, {"expected_retirement_age":1.5}):
            with self.subTest(invalid=invalid), self.assertRaises(ValidationError):
                clients.NewClient(**{"name":"Sam", **invalid})

    def test_large_directory_is_bounded_and_independent_of_financial_payloads(self):
        with closing(database.connection()) as db, db:
            rows = ((str(i), json.dumps(dict(id=str(i),name=f"Client {i:04}",phone=f"03 5550 {i:04}",
                         email=f"case{i}@example.test"))) for i in range(1200))
            db.executemany("INSERT INTO clients VALUES(?,1,?)", rows)
            p1 = directory.search(db, "Client", "", "", False, "", 1, 25)
            p2 = directory.search(db, "Client", "", "", False, "", 2, 25)
            self.assertEqual(p1["total"], 1200)
            self.assertEqual(len(p1["items"]), 25)
            self.assertTrue({r["id"] for r in p1["items"]}.isdisjoint(r["id"] for r in p2["items"]))
            match = directory.search(db, "Client", "55501199", "CASE1199@", False, "", 99, 25)
            self.assertEqual((match["page"], match["items"][0]["id"]), (1,"1199"))
            self.assertEqual(directory.search(db, "", "-", "", False, "", 1, 25)["total"], 0)
            db.execute("UPDATE client_directory SET favourite=1")
        self.assertEqual(len(clients.directory_summary()["favourites"]), 5)
        self.assertEqual(clients.directory_summary()["favourite_count"], 1201)

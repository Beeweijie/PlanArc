from contextlib import asynccontextmanager

from backend.clients import directory
from backend.clients.repository import persist
from backend.domain.snapshots import load_client
from backend.domain.client_names import split_name
from backend.core import database
from backend.meetings import index as meeting_index
from backend.samples.adviser import example
from backend.samples.retirement import retirement_example, retirement_outlook_example
from backend.samples.wealth_history import wealth_history_example

SCHEMA_VERSION = 3


def backfill_client_names(db):
    # Pre-snapshot documents still go through load_client on first use. Leave
    # their original JSON intact for the first revision archive.
    rows = db.execute("""SELECT id, json_extract(doc, '$.name') FROM clients
                         WHERE json_extract(doc, '$.file_schema_version') = 1
                         AND json_type(doc, '$.first_name') IS NULL
                         AND json_type(doc, '$.last_name') IS NULL""").fetchall()
    db.executemany("""UPDATE clients SET doc = json_insert(doc, '$.first_name', ?, '$.last_name', ?)
                      WHERE id = ?""", ((*split_name(name), cid) for cid, name in rows))


def initialise():
    (database.DATA / "audio").mkdir(parents=True, exist_ok=True)
    with database.transaction(write=True) as db:
        version = db.execute("PRAGMA user_version").fetchone()[0]
        if version > SCHEMA_VERSION:
            raise RuntimeError(f"Database schema {version} is newer than supported version {SCHEMA_VERSION}.")
        if version == 0:
            # Existing installations already have these tables. Adopt them in place.
            db.execute("CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, rev INTEGER, doc TEXT)")
            db.execute("CREATE TABLE IF NOT EXISTS revisions (client TEXT, rev INTEGER, doc TEXT, PRIMARY KEY(client,rev))")
            db.execute("CREATE TABLE IF NOT EXISTS audio (id TEXT PRIMARY KEY, client TEXT, media TEXT)")
            meeting_index.setup(db)
        if version < 2:
            directory.setup(db)
        if version < 3:
            backfill_client_names(db)
            db.execute("PRAGMA user_version = 3")
        outlook = retirement_outlook_example()
        for client in (example(), retirement_example(), wealth_history_example(), outlook):
            db.execute("INSERT OR IGNORE INTO clients(id,rev,doc) VALUES(?,?,?)",
                       (client.id, client.revision, client.model_dump_json()))
        # Upgrade only an untouched copy of the original two-file fictional case.
        row = db.execute("SELECT doc FROM clients WHERE id=? AND rev=1", (outlook.id,)).fetchone()
        if row:
            original = load_client(row[0])
            if original.plans == outlook.plans[:2] and not original.meetings and not original.choices:
                updated = original.model_copy(update={"plans":[*original.plans, outlook.plans[2]], "meetings":outlook.meetings})
                persist(db, original, updated)


@asynccontextmanager
async def lifespan(app):
    initialise()
    yield

"""One local SQLite database, shared by the business modules."""
import os
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

DATA = Path(os.environ.get("FOLIO_DATA", Path(__file__).resolve().parents[2] / ".local"))


def connection():
    return sqlite3.connect(DATA / "folio.sqlite", timeout=8)


@contextmanager
def transaction(*, write=False):
    with closing(connection()) as db, db:
        # Take the writer slot before reading the version we intend to change.
        db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        yield db

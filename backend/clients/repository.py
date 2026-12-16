"""Persistence boundary for a client and its versioned financial files."""
from datetime import datetime, timezone

from fastapi import HTTPException

from backend.core.database import transaction
from backend.domain.models import Scenario
from backend.domain.snapshots import load_client, sync_current_position


def read(db, cid):
    row = db.execute("SELECT doc FROM clients WHERE id=?", (cid,)).fetchone()
    if not row:
        raise HTTPException(404, "Client not found.")
    return load_client(row[0])


def require_client(db, cid):
    if not db.execute("SELECT 1 FROM clients WHERE id=?", (cid,)).fetchone():
        raise HTTPException(404, "Client not found.")


def _stamp_case_updates(old, updated):
    """Track changes to the case and its linked records, including shared actuals."""
    if not updated.cases:
        return

    def changed_ids(before, after):
        previous = {item.id: item for item in before}
        return {item.id for item in after if previous.get(item.id) != item}

    files = changed_ids(old.plans, updated.plans)
    files.update(choice.plan.id for choice in updated.choices[len(old.choices):])
    meetings = changed_ids(old.meetings, updated.meetings)
    previous = {case.id: case for case in old.cases}
    now = datetime.now(timezone.utc)
    # Some save paths use a shallow client copy.
    updated.cases = updated.cases.copy()
    for index, case in enumerate(updated.cases):
        original = previous.get(case.id)
        if original is None:
            stamp = case.created_at or now
        elif original != case or not files.isdisjoint(case.file_ids) or not meetings.isdisjoint(case.meeting_ids):
            stamp = now
        else:
            continue
        updated.cases[index] = case.model_copy(update={"updated_at": stamp})


def persist(db, old, updated):
    sync_current_position(updated)
    _stamp_case_updates(old, updated)
    updated.revision = old.revision + 1
    # Archive exactly the JSON the adviser saw, including older document formats.
    db.execute("INSERT INTO revisions(client,rev,doc) SELECT id,rev,doc FROM clients WHERE id=? AND rev=?",
               (old.id, old.revision))
    changed = db.execute("UPDATE clients SET rev=?,doc=? WHERE id=? AND rev=?",
                         (updated.revision, updated.model_dump_json(), old.id, old.revision))
    if changed.rowcount != 1:
        raise HTTPException(409, "This file changed in another window. Reload it before saving.")
    return updated


def update_client(cid, change, *args):
    with transaction(write=True) as db:
        old = read(db, cid)
        updated = change(old, *args)
        # A retried save may already be committed. Keep that version and its history.
        return old if updated is old else persist(db, old, updated)



def find_file(cid, fid):
    # Let SQLite extract one file. Older documents still use the original migration.
    with transaction() as db:
        row = db.execute("""
            SELECT json_extract(doc, '$.file_schema_version'),
                   CASE WHEN json_type(doc, '$.file_schema_version') IS NULL THEN doc
                        ELSE (SELECT f.value FROM json_each(doc, '$.plans') f
                              WHERE json_extract(f.value, '$.id') = ? LIMIT 1) END
            FROM clients WHERE id = ?""", (fid, cid)).fetchone()
    if row is None:
        raise HTTPException(404, "Client not found.")
    version, data = row
    if version is None:
        return next((f for f in load_client(data).plans if f.id == fid), None)
    return Scenario.model_validate_json(data) if data else None

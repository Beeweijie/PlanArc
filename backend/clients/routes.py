from fastapi import APIRouter, HTTPException, Query

from backend.core.database import transaction
from backend.domain.models import Client, ClientContact
from backend.meetings.attachments import require_recording
from . import directory
from .repository import persist, read
from .schemas import DirectoryEdit, FavouriteSetting, NewClient
from .workspace import payload

router = APIRouter()


@router.get("/api/clients")
def list_clients():
    with transaction() as db:
        return [dict(id=cid, name=name) for cid, name in db.execute("SELECT id,name FROM client_directory ORDER BY rowid")]


@router.post("/api/clients",status_code=201)
def create_client(new: NewClient):
    c = Client(**new.model_dump(exclude={"groups"}))
    with transaction(write=True) as db:
        db.execute("INSERT INTO clients VALUES(?,?,?)",(c.id,1,c.model_dump_json()))
        if new.groups:
            directory.replace_groups(db, c.id, new.groups)
    return payload(c)


@router.get("/api/directory")
def search_directory(name: str = "", phone: str = "", email: str = "", favourite: bool = False,
                     group: str = "", page: int = Query(1, ge=1), size: int = Query(25, ge=1, le=100)):
    with transaction() as db:
        return directory.search(db, name, phone, email, favourite, group, page, size)


@router.get("/api/directory/summary")
def directory_summary(current: str = ""):
    with transaction() as db:
        shortcuts = directory.search(db, "", "", "", True, "", 1, 5)
        rows = db.execute(f"SELECT {directory.DIRECTORY_COLUMNS} FROM client_directory WHERE id=?", (current,))
        active = directory.entries(db, rows)
        return dict(individual_profiles=True, current=active[0] if active else None, favourites=shortcuts["items"],
                    favourite_count=shortcuts["total"], total=db.execute("SELECT count(*) FROM client_directory").fetchone()[0],
                    groups=[row[0] for row in db.execute("SELECT DISTINCT label FROM client_groups ORDER BY label")])


@router.put("/api/directory/{cid}/favourite")
def set_favourite(cid: str, setting: FavouriteSetting):
    with transaction(write=True) as db:
        db.execute("UPDATE client_directory SET favourite=? WHERE id=?", (setting.favourite, cid))
        return directory.entry(db, cid)


@router.get("/api/directory/{cid}")
def contact_details(cid: str):
    with transaction() as db:
        entry = directory.entry(db, cid)
        client = read(db, cid)
        return dict(contact=client.model_dump(include=set(ClientContact.model_fields)),
                    version=entry["version"], groups=entry["groups"],
                    files=[dict(name=p.name, kind=p.kind, as_of=p.as_of,
                                date_of_birth=p.planning.retirement.date_of_birth) for p in client.plans])


@router.put("/api/directory/{cid}")
def edit_contact(cid: str, edit: DirectoryEdit):
    with transaction(write=True) as db:
        current = directory.entry(db, cid)
        if current["version"] != edit.version:
            raise HTTPException(409, "These contact details changed. Close this form and reopen it to edit the latest version.")
        old = read(db, cid)
        contact = {key: getattr(edit, key) for key in edit.model_fields_set.intersection(ClientContact.model_fields)}
        # A single name explicitly clears any surname on a previous two-part record.
        contact.update(name=edit.name, first_name=edit.first_name, last_name=edit.last_name)
        changed = any(getattr(old, k) != v for k, v in contact.items())
        if changed:
            persist(db, old, old.model_copy(update=contact))
        groups_changed = "groups" in edit.model_fields_set and (
            {g.casefold() for g in edit.groups} != {g.casefold() for g in current["groups"]})
        if groups_changed:
            directory.replace_groups(db, cid, edit.groups)
        if changed or groups_changed:
            # Searchable fields already advance the version through directory_update.
            db.execute("UPDATE client_directory SET version=version+1 WHERE id=? AND version=?", (cid, edit.version))
        return directory.entry(db, cid)


@router.get("/api/clients/{cid}")
def get_client(cid:str):
    with transaction() as db:
        client = read(db, cid)
    return payload(client)


@router.put("/api/clients/{cid}")
def save_file(cid:str, updated:Client):
    with transaction(write=True) as db:
        old=read(db,cid)
        if updated.id != cid or updated.revision != old.revision:
            raise HTTPException(409,"This file changed in another window. Reload it before saving.")
        updated.choices=old.choices
        updated.history=old.history
        # A changed follow-up is new work, even if the previous text was completed.
        previous = {m.id: m.follow_up.strip() for m in old.meetings}
        changed = {m.id for m in updated.meetings if previous.get(m.id) != m.follow_up.strip()}
        updated.cases = [case.model_copy(update={
            "completed_follow_ups": [mid for mid in case.completed_follow_ups if mid not in changed]
        }) for case in old.cases]
        if any(set(case.meeting_ids) - {m.id for m in updated.meetings} for case in old.cases):
            raise HTTPException(409, "A meeting belongs to a case. Refresh before saving.")
        for field in ClientContact.model_fields:
            if field in {"name", "first_name", "last_name"} and updated.name != old.name:
                continue
            if field not in {"phone", "email"} or field not in updated.model_fields_set:
                setattr(updated, field, getattr(old, field))
        if updated.plans != old.plans or updated.records != old.records:
            raise HTTPException(409,"Open the financial file to change its values. Refresh if this window is out of date.")
        for collection in (updated.records,updated.plans,updated.meetings):
            if len({x.id for x in collection}) != len(collection):
                raise HTTPException(422,"Duplicate record identifier.")
        previous_audio = {note.id: note.audio_id for note in old.meetings}
        for note in updated.meetings:
            if note.audio_id != previous_audio.get(note.id):
                require_recording(db, cid, note.audio_id)
        persist(db, old, updated)
    return payload(updated)

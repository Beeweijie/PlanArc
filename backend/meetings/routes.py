from fastapi import APIRouter, HTTPException, Query

from backend.clients.repository import persist, read
from backend.clients.cases import include_created
from backend.clients.workspace import payload
from backend.core.database import transaction
from backend.domain.models import Note
from backend.financial_files.service import add_proposed_plans
from backend.samples.adviser import example
from . import index as meeting_log
from .attachments import require_recording
from .recordings import router as recordings
from .review import router as review

router = APIRouter()
router.include_router(recordings)
router.include_router(review)


@router.get("/api/meetings")
def all_meetings(q: str = "", page: int = Query(1, ge=1), size: int = Query(25, ge=1, le=100)):
    with transaction() as db:
        return meeting_log.search(db, q, page, size)


@router.post("/api/clients/{cid}/meetings", status_code=201)
def create_meeting(cid: str, note: Note, case_id: str | None = None):
    with transaction(write=True) as db:
        client = read(db, cid)
        existing = next((m for m in client.meetings if m.id == note.id), None)
        if existing and existing != note:
            raise HTTPException(409, "This meeting already exists. Open it to edit the note.")
        if not existing:
            require_recording(db, cid, note.audio_id)
            updated = client.model_copy(update={"meetings": [note, *client.meetings]})
            client = persist(db, client, include_created(updated, case_id, meeting_id=note.id))
    return payload(client)


@router.post("/api/clients/{cid}/meetings/{meeting_id}/sample-plans")
def generate_sample_plans(cid: str, meeting_id: str):
    """Build repeatable prototype drafts for the supplied fictional transcript."""
    with transaction(write=True) as db:
        old = read(db, cid)
        meeting = next((m for m in old.meetings if m.id == meeting_id), None)
        if cid != "alex-chen" or meeting is None or not meeting.sample:
            raise HTTPException(422, "This action requires the fictional sample transcript.")
        updated = add_proposed_plans(old, example().plans)
        if updated is not old:
            for plan in updated.plans[len(old.plans):]:
                updated = include_created(updated, file_id=plan.id, meeting_id=meeting_id)
            updated = persist(db, old, updated)
    return payload(updated)

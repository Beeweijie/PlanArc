"""Case membership references client records, never copies their financial or audio data."""
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.core.database import transaction
from backend.domain.models import AdviceCase, CaseDetails, CaseStep, Client
from .repository import persist, read
from .workspace import payload

router = APIRouter()


class CaseChange(BaseModel):
    revision: int = Field(ge=1)
    details: CaseDetails | None = None
    next_steps: list[CaseStep] | None = Field(default=None, max_length=100)
    completed_follow_ups: list[str] | None = None
    adviser_notes: str | None = Field(default=None, max_length=12000)
    recommendation: str | None = Field(default=None, max_length=4000)
    file_ids: list[str] = Field(default_factory=list)
    meeting_ids: list[str] = Field(default_factory=list)
    remove: bool = False
    move_from: str | None = None


def get_case(client, case_id):
    case = next((c for c in client.cases if c.id == case_id), None)
    if not case:
        raise HTTPException(404, "Case not found for this client.")
    return case


def check_completion(client, case):
    # A blank folder can still be closed administratively. Once work is linked,
    # the status menu and the Decisions page must apply the same checks.
    if not (case.file_ids or case.meeting_ids or case.next_steps):
        return
    if not any(choice.plan.id in case.file_ids for choice in client.choices):
        raise HTTPException(422, "Record a decision in this case before marking it complete.")
    pending = any(m.id in case.meeting_ids and m.follow_up.strip() and m.id not in case.completed_follow_ups
                  for m in client.meetings)
    if pending or any(not step.done for step in case.next_steps):
        raise HTTPException(422, "Finish the open follow-ups in Decisions before marking this case complete.")


def assign(client: Client, case_id: str, file_ids=(), meeting_ids=(), remove=False):
    """Apply a batch to a private working copy, inside the caller's transaction."""
    case = get_case(client, case_id)
    files = {f.id: f.kind for f in client.plans}
    if set(file_ids) - files.keys() or set(meeting_ids) - {m.id for m in client.meetings}:
        raise HTTPException(422, "Choose files and meetings belonging to this client.")
    if remove:
        case.file_ids = [fid for fid in case.file_ids if fid not in file_ids]
        case.meeting_ids = [mid for mid in case.meeting_ids if mid not in meeting_ids]
        case.completed_follow_ups = [mid for mid in case.completed_follow_ups if mid not in meeting_ids]
        return
    plans = {fid for fid in file_ids if files[fid] == "Plan"}
    for other in client.cases:
        if other.id != case_id and (plans.intersection(other.file_ids) or set(meeting_ids).intersection(other.meeting_ids)):
            raise HTTPException(409, "This plan or meeting already belongs to another case. Remove it there first.")
    case.file_ids = list(dict.fromkeys([*case.file_ids, *file_ids]))
    case.meeting_ids = list(dict.fromkeys([*case.meeting_ids, *meeting_ids]))


def include_created(client, case_id=None, *, file_id=None, meeting_id=None):
    if file_id:
        file = next(f for f in client.plans if f.id == file_id)
        meeting_case = next((c.id for c in client.cases if meeting_id in c.meeting_ids), None)
        if meeting_case and case_id and case_id != meeting_case:
            raise HTTPException(409, "Choose the meeting’s case for this plan.")
        case_id = case_id or meeting_case
        # Resolve membership only on creation. Editing a moved plan must never move it back.
        if file.kind == "Plan" and file.copied_from:
            owners = [c.id for c in client.cases if file.copied_from in c.file_ids]
            if case_id and case_id not in owners:
                raise HTTPException(409, "Add the starting file to this case first.")
            if not case_id and len(owners) > 1:
                raise HTTPException(409, "Choose a destination case for this shared Actual.")
            if not case_id and owners:
                case_id = owners[0]
    if case_id:
        client = client.model_copy(deep=True)
        if file_id:
            assign(client, case_id, file_ids=[file_id])
        else:
            assign(client, case_id, meeting_ids=[meeting_id])
    return client


@router.post("/api/clients/{cid}/cases", status_code=201)
@router.put("/api/clients/{cid}/cases/{case_id}")
def save_case(cid: str, change: CaseChange, case_id: str | None = None):
    with transaction(write=True) as db:
        old = read(db, cid)
        if old.revision != change.revision:
            raise HTTPException(409, "This client changed in another window. Refresh before organising the case.")
        updated = old.model_copy(deep=True)
        if case_id is None:
            if not change.details or change.remove:
                raise HTTPException(422, "Enter a case title.")
            case = AdviceCase(created_at=datetime.now(timezone.utc), **change.details.model_dump())
            updated.cases.insert(0, case)
        else:
            case = get_case(updated, case_id)
            if change.details:
                for field, value in change.details.model_dump(exclude_unset=True).items():
                    setattr(case, field, value)
        if change.move_from is not None:
            source = get_case(updated, change.move_from)
            if change.remove or source.id == case.id or not (change.file_ids or change.meeting_ids):
                raise HTTPException(422, "Select items and a different destination case.")
            if set(change.file_ids) - set(source.file_ids) or set(change.meeting_ids) - set(source.meeting_ids):
                raise HTTPException(409, "These items no longer belong to the source case.")
            # Transfer membership on the same revision, without an intermediate unassigned state.
            assign(updated, source.id, change.file_ids, change.meeting_ids, remove=True)
        assign(updated, case.id, change.file_ids, change.meeting_ids, change.remove)
        if change.next_steps is not None:
            case.next_steps = change.next_steps
        if change.adviser_notes is not None:
            case.adviser_notes = change.adviser_notes
        if change.recommendation is not None:
            case.recommendation = change.recommendation.strip()
        if change.completed_follow_ups is not None:
            available = {m.id for m in updated.meetings if m.follow_up.strip() and m.id in case.meeting_ids}
            if set(change.completed_follow_ups) - available:
                raise HTTPException(422, "Choose a meeting with a follow-up in this case.")
            case.completed_follow_ups = list(dict.fromkeys(change.completed_follow_ups))
        if case.status == "Completed" and (case_id is None or get_case(old, case_id).status != "Completed"):
            check_completion(updated, case)
        persist(db, old, updated)
    return payload(updated)

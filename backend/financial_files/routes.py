from datetime import date
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from fastapi.encoders import jsonable_encoder

from backend.clients.repository import persist, read, update_client
from backend.clients.cases import include_created, get_case
from backend.clients.workspace import payload
from backend.core.database import transaction
from backend.domain.models import Choice, Scenario
from backend.planning.reports import evaluate
from . import lineage
from .schemas import BaselineUpdate, NewFile, SelectPlan
from .service import copy_or_create, save_version

router = APIRouter()


@router.post("/api/clients/{cid}/files", status_code=201)
def create_financial_file(cid: str, data: NewFile, case_id: str | None = None):
    def create(old):
        # An unassigned meeting may use a filed source without moving the meeting.
        if case_id and data.source_id and data.source_id not in get_case(old, case_id).file_ids:
            raise HTTPException(409, "Add the starting file to this case first.")
        updated = copy_or_create(old, data)
        if updated is old:
            return old
        return include_created(updated, case_id, file_id=data.id, meeting_id=data.meeting_id)
    return payload(update_client(cid, create))


@router.put("/api/clients/{cid}/files/{fid}")
def save_financial_file(cid: str, fid: str, file: Scenario, case_id: str | None = None):
    if file.id != fid or not file.as_of:
        raise HTTPException(422, "A matching file identifier and an as-at date are required.")
    def save(old):
        existing = next((f for f in old.plans if f.id == fid), None)
        if not existing and file.copied_from:
            lineage.current(old, file.copied_from, case_id)
        if case_id and existing and fid not in get_case(old, case_id).file_ids:
            raise HTTPException(409, "This file no longer belongs to this case. Refresh before saving.")
        if existing and file.kind != existing.kind:
            raise HTTPException(422, "Create a new file to change its type.")
        updated = save_version(old, fid, file)
        return updated if existing else include_created(updated, case_id, file_id=fid)
    return payload(update_client(cid, save))


@router.get("/api/clients/{cid}/files/{fid}/versions")
def versions(cid: str, fid: str, case_id: str | None = None):
    with transaction() as db:
        client = read(db, cid)
        return lineage.history(db, client, lineage.current(client, fid, case_id))


@router.get("/api/clients/{cid}/files/{fid}/lineage")
def baseline(cid: str, fid: str, case_id: str | None = None):
    with transaction() as db:
        client = read(db, cid)
        file = lineage.current(client, fid, case_id)
        source = lineage.original(db, client, file)
        if not source:
            return dict(source=None, overrides=[])
        return dict(source=source.model_dump(include={"id", "name", "version", "planning", "mortgage", "invest"}),
                    overrides=[row for _, row in lineage.differences(source, file, file)])


@router.get("/api/clients/{cid}/files/{fid}/lineage/review")
def review_baseline(cid: str, fid: str, source_id: str, case_id: str | None = None):
    with transaction() as db:
        client = read(db, cid)
        return lineage.review(db, client, lineage.current(client, fid, case_id),
                              lineage.current(client, source_id, case_id))


@router.post("/api/clients/{cid}/files/{fid}/lineage")
def update_baseline(cid: str, fid: str, update: BaselineUpdate, case_id: str | None = None):
    with transaction(write=True) as db:
        client = read(db, cid)
        updated = lineage.review(db, client, lineage.current(client, fid, case_id),
                                 lineage.current(client, update.source_id, case_id), update)
        return payload(persist(db, client, updated))


@router.post("/api/clients/{cid}/selection")
def choose(cid: str, selection: SelectPlan, case_id: str | None = None):
    with transaction() as db:
        old = read(db, cid)
    if case_id:
        ids = get_case(old, case_id).file_ids
        if selection.plan_id not in ids or (selection.compared_id and selection.compared_id not in ids):
            raise HTTPException(409, "Compare files from this case before recording a decision.")
    if old.revision != selection.revision:
        last = old.choices[-1] if old.choices else None
        matches = last and last.kept_current == selection.keep_current and (last.plan.id == selection.plan_id or
                            (selection.keep_current and last.plan.copied_from == selection.plan_id))
        if (matches and last.file_revision == selection.revision
                and (last.compared_file.id if last.compared_file else None) == selection.compared_id
                and last.rationale == selection.rationale and last.comparison_inflation_pct == selection.comparison_inflation_pct):
            return payload(old)
        raise HTTPException(409, "Reload the file to select its latest saved plan.")
    plan = next((f for f in old.plans if f.id == selection.plan_id), None)
    if plan is None:
        raise HTTPException(404, "Plan not found.")
    if plan.kind != "Plan" and not (selection.keep_current and selection.compared_id):
        raise HTTPException(422, "Choose a plan to record a client decision.")
    compared = None
    if selection.compared_id:
        compared = next((f for f in old.plans if f.id == selection.compared_id), None)
        if compared is None or compared.id == plan.id:
            raise HTTPException(422, "Choose a different saved file from this client for comparison.")
    prepared = old
    if selection.keep_current:
        if plan.kind != "Actual" or not plan.as_of or compared is None or compared.kind != "Plan":
            raise HTTPException(422, "Compare a saved Actual with a saved Plan to keep the current strategy.")
        # Store the decision as a plan derived from the dated facts in the same transaction.
        prepared = copy_or_create(old, NewFile(id=uuid4().hex, name=("Continue " + plan.name)[:90], kind="Plan",
                                               as_of=plan.as_of, source_id=plan.id, source_version=plan.version))
        plan = prepared.plans[-1]
        prepared = include_created(prepared, case_id or selection.destination_case_id, file_id=plan.id)
    # Keeping the Actual creates a fresh Plan. The alternative holds the meeting question.
    question_source = compared if selection.keep_current else plan
    meeting = next((item for item in old.meetings if item.id == question_source.meeting_id), None)

    # The forecast can take a while. Check the revision again when committing.
    choice = Choice(name=plan.name, date=date.today(), plan=plan, result=jsonable_encoder(evaluate(plan)),
                    rationale=selection.rationale, file_revision=old.revision,
                    kept_current=selection.keep_current, compared_file=compared, compared_result=jsonable_encoder(evaluate(compared)) if compared else None,
                    comparison_inflation_pct=selection.comparison_inflation_pct, client_question=meeting.client_question if meeting else "")
    cases = [case.model_copy(update={"status": "In progress"})
             if plan.id in case.file_ids and case.status == "Awaiting decision" else case
             for case in prepared.cases]
    updated = prepared.model_copy(update={"choices": [*old.choices, choice], "cases": cases})
    with transaction(write=True) as db:
        persist(db, old, updated)
    return payload(updated)

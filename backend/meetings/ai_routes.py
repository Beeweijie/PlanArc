import os
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import Field

from backend.clients.repository import read, persist
from backend.clients.workspace import payload
from backend.clients.cases import include_created
from backend.core.database import transaction
from .assistant import propose, semantic_available
from .codex_cli import executable
from .drafts import Strict, Proposal, Scope, context, build
from .speech import available, transcribe
from .insights import preview


router=APIRouter(prefix="/api/clients/{cid}/meetings/{mid}")
router.post("/analysis/preview")(preview)


class Recording(Strict):
    audio_id: UUID
    speaker_count: int = Field(default=2, ge=1, le=8)


class RequestDraft(Strict):
    scope: Scope
    mode: Literal["local","semantic","codex","openai"]
    consent: bool = False


class Reviewed(Strict):
    destination_case_id: str | None = None
    scope: Scope
    proposal: Proposal
    mode: Literal["local","semantic","codex","openai"] | None = None
    confirmed: bool = False


@router.get("/capabilities")
def capabilities(cid:str,mid:str):
    return {"speech":available(),"semantic":semantic_available(),"codex":bool(executable()),
            "openai":os.getenv("FOLIO_PLAN_PROVIDER")=="openai" and bool(os.getenv("OPENAI_API_KEY"))}


@router.post("/transcribe")
def process_audio(cid:str,mid:str,request:Recording):
    return transcribe(cid,mid,request.audio_id.hex,request.speaker_count)


@router.post("/draft")
def assistant(cid:str,mid:str,request:RequestDraft):
    with transaction() as db:
        context(read(db,cid),mid,request.scope)
    if request.mode=="openai" and os.getenv("FOLIO_PLAN_PROVIDER")!="openai":
        raise HTTPException(422,"Direct API drafting is disabled. Select Codex CLI or a local method.")
    if request.mode in ("codex", "openai") and not request.consent:
        raise HTTPException(422,"Confirm permission to send the reviewed text to OpenAI.")
    return propose(cid,mid,request.scope,request.mode)


@router.post("/review")
def review(cid:str,mid:str,request:Reviewed):
    with transaction() as db:
        old=read(db,cid)
    _,preview=build(old,mid,request.scope,request.proposal)
    return preview


@router.post("/approve",status_code=201)
def approve(cid:str,mid:str,request:Reviewed):
    if not request.confirmed:
        raise HTTPException(422,"Confirm the draft in the adviser workspace.")
    with transaction(write=True) as db:
        old=read(db,cid)
        plan,preview=build(old,mid,request.scope,request.proposal)
        if not plan:
            raise HTTPException(422," ".join(preview["issues"]))
        if request.mode in ("semantic", "codex", "openai"):
            plan.generation_method = "ai"
        updated=old.model_copy(update={"plans":[*old.plans,plan]})
        updated=persist(db,old,include_created(updated, request.destination_case_id, file_id=plan.id, meeting_id=mid))
    return {"workspace":payload(updated),"id":plan.id}

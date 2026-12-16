"""Scoped MCP server. Read and model only, with no save/selection tool."""
import os
from typing import Any

from mcp.server.fastmcp import FastMCP
from fastapi import HTTPException
from fastapi.encoders import jsonable_encoder

from backend.clients.repository import read
from backend.core.database import transaction
from .drafts import Proposal, Scope, build, context


server = FastMCP("PlanArc meeting plans", log_level="ERROR")


def bound():
    with transaction() as db:
        client = read(db, os.environ["FOLIO_CLIENT"])
    mid = os.environ["FOLIO_MEETING"]
    scope = Scope.model_validate_json(os.environ["FOLIO_SCOPE"])
    return client,mid,scope


@server.tool()
def reviewed_meeting() -> dict[str,Any]:
    """Return reviewed speaker turns for the assigned meeting and the selected file's horizon."""
    source,note = context(*bound())
    return {"years":source.planning.retirement.years,
            "turns":[{"turn":i,"role":t.role,"text":t.text} for i,t in enumerate(note.transcript,1)
                     if t.role in ("Client","Adviser")]}


@server.tool()
def draft_plan(proposal: Proposal) -> dict[str,Any]:
    """Model a new Plan against the assigned starting file. Use only client-supported changes in AUD.
    Cite numbered client turns, keep unknown details null and put unresolved questions in follow_up.
    Return a draft and local preview for adviser review. Never persist or select it."""
    try:
        plan, preview = build(*bound(), proposal)
        return jsonable_encoder({"proposal":proposal, "preview":preview,
                                 "source":plan.copied_from if plan else None})
    except HTTPException as exc:
        return {"error":exc.detail}


if __name__=="__main__":
    server.run(transport="stdio")

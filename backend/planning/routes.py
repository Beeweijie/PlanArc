from fastapi import APIRouter, HTTPException
from datetime import date
from pydantic import BaseModel

from backend.clients.repository import find_file, require_client
from backend.core.database import transaction
from backend.domain.models import CashMovement, Scenario
from .cash_summary import cash_summary
from .movements import apply_movement
from .reports import evaluate, planning_summary
from .retirement import retirement_report
from .schedule import forecast_limit
from .timeline import baseline, forecast, project

router = APIRouter()


def required_file(cid, fid, kind=None):
    file = find_file(cid, fid)
    if file is None or (kind and file.kind != kind):
        label = {"Plan": "Forecast plan", "Actual": "Actual file"}.get(kind, "Financial file")
        raise HTTPException(404, f"{label} not found for this client.")
    return file


def check_forecast_period(file, through):
    if through is not None and (not file.as_of or not file.as_of <= through <= forecast_limit(file.as_of)):
        raise HTTPException(422, "Choose an end date within 120 years of the file date.")


@router.get("/api/clients/{cid}/files/{fid}/forecast")
def file_forecast(cid: str, fid: str, through: date | None = None):
    file = required_file(cid, fid, "Plan")
    check_forecast_period(file, through)
    return forecast(file, through)


@router.get("/api/clients/{cid}/files/{fid}/analysis")
def file_analysis(cid: str, fid: str):
    file = required_file(cid, fid)
    return planning_summary(file)


@router.get("/api/clients/{cid}/files/{fid}/baseline")
def file_baseline(cid: str, fid: str, hold_flat: bool = True, through: date | None = None):
    file = required_file(cid, fid, "Actual")
    check_forecast_period(file, through)
    return baseline(file, hold_flat, through)


@router.get("/api/clients/{cid}/files/{fid}/retirement")
def file_retirement(cid: str, fid: str):
    file = required_file(cid, fid)
    return retirement_report(file)


@router.get("/api/clients/{cid}/files/{fid}/cash-summary")
def file_cash_summary(cid: str, fid: str, months: int = 1):
    if months not in (1, 3, 12):
        raise HTTPException(422, "Choose a one, three or twelve month period.")
    file = required_file(cid, fid)
    return cash_summary(file, months)


@router.get("/api/clients/{cid}/files/{fid}/projection")
def file_projection(cid: str, fid: str):
    file = required_file(cid, fid, "Plan")
    run = project(file)
    return {key: run[key] for key in ("points", "events", "missing")}


class MovementDraft(BaseModel):
    file: Scenario
    event: CashMovement


@router.post("/api/clients/{cid}/movement-preview")
def movement_preview(cid: str, draft: MovementDraft):
    with transaction() as db:
        require_client(db, cid)
    try:
        return apply_movement(draft.file, draft.event)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


class Reconciliation(BaseModel):
    plan: Scenario
    actual: Scenario


@router.post("/api/clients/{cid}/reconciliation")
def reconcile(cid: str, pair: Reconciliation):
    with transaction() as db:
        require_client(db, cid)
    plan, actual = pair.plan, pair.actual
    if actual.kind != "Actual" or plan.kind != "Plan" or not actual.as_of or not plan.as_of:
        raise HTTPException(422, "Choose a dated Actual and Plan.")
    try:
        end = plan.as_of.replace(year=plan.as_of.year + plan.years)
    except ValueError:
        end = date(plan.as_of.year + plan.years, 2, 28)
    if not plan.as_of <= actual.as_of <= end:
        return {"available": False, "reason": "The Actual date falls outside this plan’s forecast period."}
    run = project(plan, through=actual.as_of)
    if not run["points"]:
        return {"available": False, "reason": "Add opening records to the plan before matching balances."}
    return {"available": True, "date": actual.as_of, "forecast": run["points"][-1],
            "positions": run["positions"], "events": run["events"], "notes": run["missing"]}


@router.post("/api/clients/{cid}/preview")
def preview_plan(cid: str, plan: Scenario, include_trend: bool = False):
    if "records" in plan.model_fields_set:
        with transaction() as db:
            require_client(db, cid)
    else:
        stored = find_file(cid, plan.id)
        plan = plan.model_copy(update={"records": stored.records if stored else []})
    return evaluate(plan, include_trend=include_trend)

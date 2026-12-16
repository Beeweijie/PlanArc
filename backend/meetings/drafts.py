"""Financial validation is shared by the MCP preview and the adviser-only commit."""
from decimal import Decimal
from uuid import uuid4

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator

from backend.domain.models import MeetingBasis, Scenario
from backend.domain.planning_models import SpendingGoal
from backend.financial_files.service import copy_or_create
from backend.financial_files.schemas import NewFile
from backend.planning.finance import position
from backend.planning.retirement import retirement_report


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Goal(Strict):
    name: str = Field(min_length=1, max_length=100)
    annual_amount: float | None = Field(ge=0, le=1e12)
    start_year: int | None = Field(ge=1, le=100)
    duration: int | None = Field(ge=1, le=100)
    evidence: int = Field(ge=1, description="One-based client turn number supporting this goal.")


class Proposal(Strict):
    name: str = Field(min_length=1, max_length=90)
    summary: str = Field(max_length=1800)
    follow_up: str = Field(max_length=1100)
    retirement_age: int | None = Field(ge=0, le=120)
    age_evidence: int | None = Field(ge=1)
    goals: list[Goal] = Field(max_length=20)
    mortgage: float = Field(default=0, ge=0, le=1e8)
    invest: float = Field(default=0, ge=0, le=1e8)
    allocation_evidence: int | None = Field(default=None, ge=1)


class Scope(Strict):
    # Older MCP callers explicitly require an Actual. New callers pin either type.
    actual_id: str | None = None
    actual_version: int | None = None
    source_id: str | None = None
    source_version: int | None = None
    revision: int

    @model_validator(mode="after")
    def one_source(self):
        legacy = self.actual_id is not None and self.actual_version is not None
        current = self.source_id is not None and self.source_version is not None
        if not ((legacy and self.source_id is self.source_version is None)
                or (current and self.actual_id is self.actual_version is None)):
            raise ValueError("Choose one versioned starting file.")
        return self


def context(client, mid, scope):
    if client.revision != scope.revision:
        raise HTTPException(409, "The meeting or client changed. Reload before drafting.")
    source = next((p for p in client.plans if p.id == (scope.source_id or scope.actual_id)
                   and (scope.actual_id is None or p.kind == "Actual") and p.as_of), None)
    note = next((n for n in client.meetings if n.id == mid), None)
    if not source or not note:
        raise HTTPException(404, "Choose a saved meeting and dated starting file from this client.")
    case = next((c for c in client.cases if mid in c.meeting_ids), None)
    if case and source.id not in case.file_ids:
        raise HTTPException(409, "Add the starting file to this meeting’s case first.")
    if source.version != (scope.source_version if scope.source_id else scope.actual_version):
        raise HTTPException(409, "The starting file has changed. Reload it before continuing.")
    if not any(t.role=="Client" for t in note.transcript):
        raise HTTPException(422, "Assign at least one client turn and save the transcript first.")
    return source, note


def build(client, mid, scope, draft):
    source, note = context(client, mid, scope)
    def cite(n):
        if not n or n>len(note.transcript) or note.transcript[n-1].role!="Client":
            raise HTTPException(422, "Every change must cite a saved client turn. Check the speaker and evidence number.")
        return note.transcript[n-1].text
    evidence = []
    issues = []
    if draft.retirement_age is not None:
        evidence.append(cite(draft.age_evidence))
    if draft.mortgage or draft.invest:
        evidence.append(cite(draft.allocation_evidence))
    for g in draft.goals:
        evidence.append(cite(g.evidence))
        if None in (g.annual_amount,g.start_year,g.duration):
            issues.append(g.name+" needs an annual amount, start year and duration.")
        elif source.planning.retirement.years and g.start_year+g.duration-1>source.planning.retirement.years:
            issues.append(g.name+" extends beyond the retirement horizon.")
    if not evidence:
        issues.append("Confirm a retirement age, spending goal or monthly allocation before creating a plan.")
    added = copy_or_create(client, NewFile(id=uuid4().hex, name=draft.name, kind="Plan",
                           as_of=source.as_of, source_id=source.id, source_version=source.version))
    plan = added.plans[-1]
    plan.meeting_id = mid
    plan.generation_method = "meeting"
    plan.meeting_basis = MeetingBasis(summary=draft.summary,follow_up=draft.follow_up,
                                     quotes=list(dict.fromkeys(evidence)),revision=client.revision)
    retirement = plan.planning.retirement
    if draft.retirement_age is not None:
        retirement.retirement_age = draft.retirement_age
        retirement.retirement_date = None
    # The extractor returns zero for allocations that were not discussed.
    if draft.mortgage:
        plan.mortgage = Decimal(str(draft.mortgage))
    if draft.invest:
        plan.invest = Decimal(str(draft.invest))
    if draft.mortgage or draft.invest:
        pos = position(source)
        if not pos["cash_flow_ready"] or plan.mortgage+plan.invest>pos["surplus"]:
            issues.append("Monthly allocations exceed the confirmed surplus or income and expenses are incomplete.")
        if draft.mortgage:
            loans = [r for r in source.records if r.kind=="Loan"]
            if len(loans)!=1:
                issues.append("Select a single loan in a manual plan before modelling extra repayments.")
            else:
                plan.loan_id = loans[0].id
    if issues:
        return None, {"issues":issues}
    names = {g.name.casefold() for g in retirement.goals}
    for g in draft.goals:
        if g.name.casefold() in names or len(retirement.goals)>=50:
            return None, {"issues":["Check for duplicate goals or the 50-goal limit, including inherited goals."]}
        names.add(g.name.casefold())
        retirement.goals.append(SpendingGoal(**g.model_dump(exclude={"evidence"})))
    # Recheck collected inputs, including the full copied file, before any persistence.
    plan = Scenario.model_validate(plan.model_dump())
    report = retirement_report(plan)
    return plan, {"issues":[], "first_gap":report.get("first_shortfall_date"),
                  "super_end":report.get("super_depleted_date"),"notes":report.get("issues",[])[:3],
                  "first_budget":(sum(float(report["rows"][0][key]) for key in ("base_budget_today","goals_today","one_off_today"))
                   if report.get("rows") else None)}

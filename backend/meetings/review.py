"""Local meeting review. Extract only explicit statements and recheck before committing."""
from decimal import Decimal
import re
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from pydantic import Field, ValidationError

from backend.clients.cases import include_created
from backend.clients.repository import read, update_client
from backend.clients.workspace import payload
from backend.core.database import transaction
from backend.domain.models import MeetingBasis, Scenario
from backend.domain.planning_models import SpendingGoal
from backend.financial_files.schemas import NewFile
from backend.financial_files.service import copy_or_create, save_version
from .assistant import local_proposal
from .drafts import Strict

router = APIRouter(prefix="/api/clients/{cid}/meetings/{mid}")
AMOUNT = r"(?:\$|aud ?)(?P<amount>(?:\d{1,3}(?:,\d{3})+|\d{1,12})(?:\.\d{1,2})?)"
BALANCE = re.compile(
    r"(?:(?:my|our|the) )?(?P<account>.{2,100}?) (?:balance )?(?:is|has|holds|stands at) "
    r"(?:now |currently )?" + AMOUNT + r"(?: today| now)?[.]?", re.I)
HELD_BALANCE = re.compile(
    r"(?:I|we) (?:currently )?have " + AMOUNT + r" in (?:my|our|the) (?P<account>.{2,100}?)[.]?", re.I)


def meeting_context(client, mid):
    note = next((m for m in client.meetings if m.id == mid), None)
    if not note:
        raise HTTPException(404, "Meeting not found.")
    owner = next((c for c in client.cases if mid in c.meeting_ids), None)
    files = [p for p in client.plans if p.as_of and (not owner or p.id in owner.file_ids)]
    return note, owner, files


def analyse(note, actual):
    turns = [dict(role=t.role, text=t.text, turn=i) for i,t in enumerate(note.transcript, 1)
             if t.role == "Client"]
    facts = {}
    if actual:
        for line in turns:
            statement = line["text"].strip()
            match = BALANCE.fullmatch(statement) or HELD_BALANCE.fullmatch(statement)
            if not match:
                continue
            matches = [r for r in actual.records if r.kind == "Cash" and
                       r.name.casefold() == match["account"].casefold()]
            if len(matches) != 1:
                continue
            account = matches[0]
            amount = Decimal(match["amount"].replace(",", ""))
            if amount <= 10**12:
                facts.setdefault(account.id, {})[amount] = dict(record=account.id, label=account.name,
                    current=account.amount, proposed=amount, turn=line["turn"])
    changes, warnings = [], []
    for values in facts.values():
        if len(values) > 1:
            warnings.append("Conflicting balances for " + next(iter(values.values()))["label"] + ". Check the transcript.")
        else:
            changes.extend(values.values())
    try:
        draft = local_proposal({"turns":turns})
    except (ValueError, ValidationError):
        draft = None
        warnings.append("Some inputs could not be read. Review the client's wording.")
    suggestions = []
    age = draft.retirement_age if draft else None
    if note.insights is not None:
        # Only adviser-saved, cited alternatives can be selected. Never resurrect
        # a dismissed alternative through local extraction on the Plans tab.
        for i, item in enumerate(note.insights.scenarios):
            if item.spending:
                suggestions.append(dict(key=f"reviewed-{i}", turn=item.turn, adviser_adjusted=item.adviser_adjusted,
                                        **item.spending.model_dump()))
    elif draft:
        for goal in draft.goals:
            if None in (goal.annual_amount, goal.start_year, goal.duration) or min(goal.duration, goal.start_year) < 1:
                warnings.append(f"Check the amount and dates for {goal.name} in turn {goal.evidence}.")
                continue
            if goal.start_year + goal.duration > 101:
                continue
            key = f"{goal.evidence}-{len(suggestions)}"
            suggestions.append(dict(key=key, name=goal.name, amount=goal.annual_amount,
                                    start=goal.start_year, years=goal.duration, turn=goal.evidence))
    return dict(changes=changes, warnings=warnings, suggestions=suggestions, age=age,
                age_turn=draft.age_evidence if draft else None, client_turns=len(turns))


@router.get("/analysis")
def analysis(cid: str, mid: str, actual_id: str = ""):
    with transaction() as db:
        client = read(db, cid)
    note, _, files = meeting_context(client, mid)
    actual = next((p for p in files if p.id == actual_id and p.kind == "Actual"), None)
    if actual_id and not actual:
        raise HTTPException(409, "Choose an Actual from this meeting's case.")
    return dict(revision=client.revision, **analyse(note, actual))


class Review(Strict):
    revision: int
    source_id: str
    source_version: int


def checked(client, mid, request):
    note, owner, files = meeting_context(client, mid)
    source = next((p for p in files if p.id == request.source_id), None)
    if client.revision != request.revision or not source or source.version != request.source_version:
        raise HTTPException(409, "The meeting or starting file changed. Reload and review the figures again.")
    return note, owner, source


class ApplyFacts(Review):
    records: list[str] = Field(min_length=1)


@router.post("/apply-facts")
def apply_facts(cid: str, mid: str, request: ApplyFacts):
    def change(client):
        note, _, actual = checked(client, mid, request)
        if actual.kind != "Actual":
            raise HTTPException(422, "Choose an Actual to update.")
        values = {v["record"]: v["proposed"] for v in analyse(note, actual)["changes"]
                  if v["current"] != v["proposed"]}
        if set(request.records) - values.keys():
            raise HTTPException(422, "Select a changed and unambiguous balance.")
        updated = actual.model_copy(deep=True)
        for record in updated.records:
            if record.id in request.records:
                record.amount = values[record.id]
                record.source = "Meeting · " + note.title
        try:
            updated = Scenario.model_validate(updated.model_dump())
        except ValidationError as exc:
            raise HTTPException(422, exc.errors()[0]["msg"]) from exc
        return save_version(client, updated.id, updated)
    return payload(update_client(cid, change))


class Selection(Strict):
    key: str
    title: str = Field(min_length=1, max_length=90)


class MakePlans(Review):
    destination_case_id: str | None = None
    selections: list[Selection] = Field(min_length=1, max_length=20)


@router.post("/plans", status_code=201)
def make_plans(cid: str, mid: str, request: MakePlans):
    def change(client):
        note, _, source = checked(client, mid, request)
        report = analyse(note, None)
        proposals = {item["key"]:item for item in report["suggestions"]}
        seen = set()
        updated = client
        for choice in request.selections:
            if choice.key not in proposals or choice.key in seen:
                raise HTTPException(422, "Choose each suggestion once from this meeting.")
            seen.add(choice.key)
            item = proposals[choice.key]
            updated = copy_or_create(updated, NewFile(id=uuid4().hex, name=choice.title, kind="Plan",
                as_of=source.as_of, source_id=source.id, source_version=source.version))
            plan = updated.plans[-1]
            settings = plan.planning.retirement
            if settings.years and item["start"]+item["years"]-1 > settings.years:
                raise HTTPException(422, "The spending goal exceeds the starting file's retirement period.")
            # Alternative amounts for the same objective replace it, never stack it twice.
            matches = [g for g in settings.goals if g.name.casefold() in
                       (item["name"].casefold(), "retirement " + item["name"].casefold())]
            if len(matches) > 1 or (not matches and len(settings.goals) >= 50):
                raise HTTPException(422, "Review duplicate goals or the 50-goal limit in the starting file.")
            goal = SpendingGoal(id=matches[0].id if matches else uuid4().hex, name=item["name"],
                                annual_amount=item["amount"], start_year=item["start"], duration=item["years"])
            settings.goals = [g for g in settings.goals if g.id != goal.id] + [goal]
            turns = [item["turn"]]
            if report["age"] is not None:
                settings.retirement_age, settings.retirement_date = report["age"], None
                turns.append(report["age_turn"])
            plan.meeting_id, plan.generation_method = note.id, "ai" if note.insights else "meeting"
            plan.meeting_basis = MeetingBasis(summary=(note.analysis_summary or choice.title)[:1800],
                follow_up=note.follow_up[:1100], revision=client.revision,
                quotes=[note.transcript[i-1].text for i in dict.fromkeys(turns)])
            updated = include_created(updated, request.destination_case_id, file_id=plan.id, meeting_id=mid)
        return updated
    return payload(update_client(cid, change))

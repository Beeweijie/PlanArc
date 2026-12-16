"""File copies and optimistic versions operate on the owning client's snapshot."""
from datetime import datetime, timezone

from fastapi import HTTPException

from backend.domain.models import Client, Scenario
from backend.domain.snapshots import latest_actual
from .schemas import NewFile


def apply_profile_defaults(client: Client, file: Scenario):
    retirement = file.planning.retirement
    if client.date_of_birth:
        retirement.date_of_birth = client.date_of_birth
    if retirement.retirement_date is None and retirement.retirement_age is None:
        retirement.retirement_age = client.expected_retirement_age


def pin_source(file, source):
    file.copied_from, file.copied_version = source.id, source.version
    if file.kind == "Plan":
        if source.kind == "Actual":
            file.root_actual_id, file.root_actual_version = source.id, source.version
        else:
            file.root_actual_id, file.root_actual_version = source.root_actual_id, source.root_actual_version


def copy_or_create(old: Client, data: NewFile):
    source = next((f for f in old.plans if f.id == data.source_id), None)
    variation = data.kind == "Plan" and source is not None and source.kind == "Plan"
    meeting_id = data.meeting_id or (source.meeting_id if variation else None)
    existing = next((f for f in old.plans if f.id == data.id), None)
    if existing:
        if ((existing.name, existing.kind, existing.as_of, existing.copied_from, existing.meeting_id)
                == (data.name, data.kind, data.as_of, data.source_id, meeting_id)
                and data.source_version in (None, existing.copied_version)
                and all(getattr(existing.planning.retirement, k) == getattr(data, k)
                        for k in data.model_fields_set & {"annual_target", "annual_super_draw"})):
            return old
        raise HTTPException(409,"A different file already uses this identifier.")
    new_file = Scenario(id=data.id, name=data.name, kind=data.kind, as_of=data.as_of,
                        created_at=datetime.now(timezone.utc),
                        generation_method="variation" if variation else "meeting" if meeting_id else "manual")
    if data.source_id:
        if not source:
            raise HTTPException(404,"Source financial file not found for this client.")
        if data.source_version is not None and data.source_version != source.version:
            raise HTTPException(409,"The source file has changed. Refresh before copying it.")
        # Copy each record so edits to the new Plan leave the source balances intact.
        new_file.records = [r.model_copy(deep=True) for r in source.records]
        pin_source(new_file, source)
        new_file.planning = source.planning.model_copy(deep=True)
        new_file.confirmed_empty_groups = list(source.confirmed_empty_groups)
        # Source balances are copied verbatim. Carry entries only when their
        # relationship to the opening snapshot is the same in both files.
        if source.as_of:
            new_file.events = [e.model_copy(deep=True) for e in source.events
                if (e.date <= min(source.as_of, data.as_of) or
                    (data.kind == "Plan" and e.date > max(source.as_of, data.as_of)))]
        if variation:
            new_file.meeting_id = source.meeting_id
            new_file.meeting_basis = source.meeting_basis.model_copy(deep=True) if source.meeting_basis else None
            for field in ("mortgage","invest","years","loan_id","return_rate"):
                setattr(new_file,field,getattr(source,field))
    if not variation:
        apply_profile_defaults(old, new_file)
    if data.meeting_id:
        meeting = next((item for item in old.meetings if item.id == data.meeting_id), None)
        if not meeting:
            raise HTTPException(404, "Meeting not found for this client.")
        if data.kind != "Plan" or not source:
            raise HTTPException(422, "Choose a saved file as the baseline for a meeting plan.")
        new_file.meeting_id = meeting.id
        if variation and source.meeting_id != meeting.id:
            new_file.meeting_basis = None
        if not variation and meeting.retirement_age is not None:
            new_file.planning.retirement.retirement_age = meeting.retirement_age
            new_file.planning.retirement.retirement_date = None
        goals = {goal.id: goal for goal in new_file.planning.retirement.goals}
        if not variation:
            goals.update({goal.id: goal.model_copy(deep=True) for goal in meeting.goals})
        if len(goals) > 50:
            raise HTTPException(422, "A plan can contain up to 50 spending goals.")
        new_file.planning.retirement.goals = list(goals.values())
    if data.kind == "Plan":
        for field in data.model_fields_set & {"annual_target", "annual_super_draw"}:
            setattr(new_file.planning.retirement, field, getattr(data, field))
    updated = old.model_copy(deep=True)
    updated.plans.append(new_file)
    return updated


def save_version(old: Client, fid: str, file: Scenario, *, updating_source=False):
    previous = next((f for f in old.plans if f.id == fid), None)
    if previous and not updating_source:
        for key in ("created_at", "generation_method", "root_actual_id", "root_actual_version",
                    "copied_from", "copied_version", "meeting_id", "meeting_basis"):
            setattr(file, key, getattr(previous, key))
    if previous and previous.as_of and previous.as_of != file.as_of and any(
        min(previous.as_of, file.as_of) < event.date <= max(previous.as_of, file.as_of) for event in previous.events
    ):
        raise HTTPException(422, "This date would move an entry across the opening balances. Copy the file and reconcile the opening figures at the new date.")
    if previous and previous.version != file.version:
        if previous.version == file.version+1 and previous.model_dump(exclude={"version"}) == file.model_dump(exclude={"version"}):
            return old
        raise HTTPException(409,"This financial file has a newer version. Reload before applying your changes.")
    if previous is None and file.version != 0:
        raise HTTPException(404,"Financial file not found.")
    if previous is None:
        # The comparison editor saves its first draft directly through PUT.
        file.created_at = datetime.now(timezone.utc)
        file.generation_method = "manual"
        file.root_actual_id = file.root_actual_version = None
        file.meeting_id = file.meeting_basis = None
        if file.copied_from:
            parent = next((f for f in old.plans if f.id == file.copied_from), None)
            if not parent or parent.version != file.copied_version:
                raise HTTPException(409, "Reload the source before saving this variation.")
            pin_source(file, parent)
            if parent.kind == file.kind == "Plan":
                file.generation_method = "variation"
                file.meeting_id, file.meeting_basis = parent.meeting_id, parent.meeting_basis
        else:
            file.copied_version = None
    updated = old.model_copy(deep=True)
    file.version += 1
    if previous:
        updated.plans = [file if f.id == fid else f for f in updated.plans]
    else:
        updated.plans.append(file)
    return updated


def add_proposed_plans(client, candidates):
    existing = {file.id for file in client.plans}
    actual = latest_actual(client)
    records = actual.records if actual else []
    additions = []
    for plan in candidates:
        if plan.kind == "Plan" and plan.id not in existing:
            proposal = plan.model_copy(deep=True, update={"records": [r.model_copy(deep=True) for r in records]})
            apply_profile_defaults(client, proposal)
            additions.append(proposal)
            existing.add(plan.id)
    return client.model_copy(update={"plans": [*client.plans, *additions]}) if additions else client

"""Pinned financial snapshots and explicit, three-way baseline updates."""
from copy import deepcopy

from fastapi import HTTPException
from pydantic import ValidationError

from backend.domain.models import Scenario
from backend.domain.snapshots import load_client
from .service import pin_source, save_version


def current(client, fid, case_id=None):
    file = next((f for f in client.plans if f.id == fid), None)
    if not file:
        raise HTTPException(404, "Financial file not found.")
    if case_id and not any(c.id == case_id and fid in c.file_ids for c in client.cases):
        raise HTTPException(409, "This file is outside the case. Refresh the case before continuing.")
    return file


def archive(db, cid, fid, version=None):
    # Use the archived document only for clients predating independent files.
    rows = db.execute("""
        SELECT json_extract(f.value,'$.version') AS v, f.value,
               CASE WHEN json_type(doc,'$.file_schema_version') IS NULL THEN doc END
        FROM revisions, json_each(doc,'$.plans') f
        WHERE client=? AND json_extract(f.value,'$.id')=?
          AND (? IS NULL OR coalesce(json_extract(f.value,'$.version'),1)=?)
        ORDER BY rev DESC
    """, (cid, fid, version, version))
    seen = set()
    for v, raw, legacy in rows:
        if v in seen:
            continue
        seen.add(v)
        yield current(load_client(legacy), fid) if legacy else Scenario.model_validate_json(raw)


def original(db, client, file):
    if not file.copied_from or not file.copied_version:
        return None
    source = next((f for f in client.plans if f.id == file.copied_from), None)
    if source and source.version == file.copied_version:
        return source
    return next(archive(db, client.id, file.copied_from, file.copied_version), None)


FIELDS = ("as_of", "planning", "mortgage", "invest", "years", "loan_id", "return_rate",
          "records", "events", "confirmed_empty_groups")
LABELS = {"annual_target": "Base annual budget", "annual_super_draw": "Annual Super withdrawal",
          "as_of": "Balance date", "invest": "Monthly investment", "mortgage": "Extra mortgage payment",
          "years": "Forecast years", "planning": "", "details": ""}
KEYED = {("records",), ("events",), ("planning", "retirement", "goals")}


def inputs(file):
    return file.model_dump(include=set(FIELDS)) if file else {}


def differences(base, local, incoming):
    """Match records and goals by stable id. Keep ordered funding instructions atomic."""
    def walk(path, labels, before, ours, theirs):
        if before == ours == theirs:
            return
        values = before, ours, theirs
        if path in KEYED and all(isinstance(v, list) and len({r["id"] for r in v}) == len(v) for v in values):
            groups = [{r["id"]: r for r in v} for v in values]
            for rid in dict.fromkeys(k for group in groups for k in group):
                items = [group.get(rid) for group in groups]
                sample = next(r for r in items if r)
                name = sample.get("name") or f"{sample.get('kind')} {sample.get('date')}"
                yield from walk((*path, rid), [*labels, name], *items)
        elif all(isinstance(v, dict) for v in values):
            for key in before:
                label = LABELS.get(key, key.replace("_", " ").capitalize())
                if path and key == "years":
                    label = "Years"
                yield from walk((*path, key), [*labels, label], *(v.get(key) for v in values))
        else:
            key = "/".join(p.replace("~", "~0").replace("/", "~1") for p in path)
            yield path, dict(key=key, label=" · ".join(filter(None, labels)), before=before,
                             current=ours, incoming=theirs, overridden=ours != before)
    yield from walk((), [], inputs(base), inputs(local), inputs(incoming))


def replace_value(data, path, value):
    cursor = data
    for part in path[:-1]:
        cursor = next(r for r in cursor if r["id"] == part) if isinstance(cursor, list) else cursor[part]
    if isinstance(cursor, list):
        pos = next((i for i, item in enumerate(cursor) if item["id"] == path[-1]), len(cursor))
        cursor[pos:pos + 1] = [] if value is None else [deepcopy(value)]
    else:
        cursor[path[-1]] = deepcopy(value)


def history(db, client, file):
    saved = {file.version: file}
    for item in archive(db, client.id, file.id):
        saved.setdefault(item.version, item)
    result = []
    for version, item in sorted(saved.items(), reverse=True):
        prior = saved.get(version - 1)
        changes = []
        if prior:
            changes = [row for _, row in differences(prior, item, item)]
            if prior.name != item.name:
                changes.append(dict(label="Name", key="name", before=prior.name, current=item.name))
        result.append(dict(version=version, name=item.name, as_of=item.as_of,
                           source_id=item.copied_from, source_version=item.copied_version,
                           annual_target=item.planning.retirement.annual_target,
                           annual_super_draw=item.planning.retirement.annual_super_draw, changes=changes))
    return result


def review(db, client, plan, source, update=None):
    if plan.kind != "Plan" or plan.id == source.id or (source.id != plan.copied_from and source.kind != "Actual"):
        raise HTTPException(422, "Choose the parent plan or an Actual snapshot.")
    base = original(db, client, plan)
    # An unversioned legacy source is never presumed to match today's numbers.
    if base is None:
        base = plan
    changes = [(path, row) for path, row in differences(base, plan, source)
               if row["incoming"] != row["before"] and row["incoming"] != row["current"]]
    if update is None:
        return dict(version=plan.version, source_id=source.id, source_version=source.version,
                    unverified=not plan.copied_version or base is plan, changes=[row for _, row in changes])
    if plan.version != update.version or source.version != update.source_version:
        raise HTTPException(409, "The plan or source changed. Refresh before reviewing again.")
    accepted = set(update.accept)
    if accepted - {row["key"] for _, row in changes}:
        raise HTTPException(409, "Review the latest changes before applying them.")
    if source.id == plan.copied_from and source.version == plan.copied_version:
        raise HTTPException(409, "This plan already uses that source version.")
    data = plan.model_dump()
    for path, row in changes:
        if row["key"] in accepted:
            replace_value(data, path, row["incoming"])
    if not data["as_of"]:
        raise HTTPException(422, "A balance date is required.")
    try:
        revised = Scenario.model_validate(data)
    except ValidationError as exc:
        raise HTTPException(422, exc.errors()[0]["msg"]) from exc
    ids = {r.id for r in revised.records}
    if (revised.loan_id and revised.loan_id not in ids) or any(
            a.record_id not in ids for a in revised.planning.retirement.funding_accounts):
        raise HTTPException(422, "Keep linked accounts or update their funding instructions together.")
    pin_source(revised, source)
    return save_version(client, revised.id, revised, updating_source=True)

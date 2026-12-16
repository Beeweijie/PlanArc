from copy import deepcopy
from datetime import date
import json

from .models import Client, Scenario


def load_client(document: str) -> Client:
    raw = json.loads(document)
    if "file_schema_version" not in raw:
        # Earlier files had one client-wide list of balances. Materialise an
        # independent starting point for each existing plan on first load.
        records = raw.get("records", [])
        dated_records = [r["as_of"] for r in records if r.get("as_of")]
        meeting_dates = [m["day"] for m in raw.get("meetings", []) if m.get("day")]
        as_of = max(dated_records or meeting_dates or [date.today().isoformat()])
        plans = raw.setdefault("plans", [])
        for plan in plans:
            plan.setdefault("records", deepcopy(records))
            plan.setdefault("as_of", as_of)
        if records:
            actual_id = "recorded-position"
            while any(p["id"] == actual_id for p in plans):
                actual_id += "-actual"
            plans.append(dict(id=actual_id, name="Recorded financial position",
                              kind="Actual", as_of=as_of, records=deepcopy(records)))
        raw["file_schema_version"] = 1
    client = Client.model_validate(raw)
    # Older files may have a direct source but no denormalised Actual reference.
    files = {f.id: f for f in client.plans}
    for plan in client.plans:
        if plan.kind != "Plan" or plan.root_actual_id or not plan.copied_version:
            continue
        node, seen = plan, {plan.id}
        while (parent := files.get(node.copied_from)) and parent.id not in seen:
            if parent.kind == "Actual":
                plan.root_actual_id, plan.root_actual_version = parent.id, node.copied_version
                break
            if parent.version != node.copied_version:
                break
            seen.add(parent.id)
            node = parent
    return client


def latest_actual(client: Client) -> Scenario | None:
    actuals = (p for p in reversed(client.plans) if p.kind == "Actual")
    return max(actuals, key=lambda p: p.as_of or date.min, default=None)


def sync_current_position(client: Client):
    actual = latest_actual(client)
    client.records = [r.model_copy(deep=True) for r in actual.records] if actual else []

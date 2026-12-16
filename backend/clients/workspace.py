"""Build the response after a write has released its database lock."""
from datetime import datetime, timezone

from backend.domain.snapshots import latest_actual
from backend.planning.finance import position, totals
from backend.planning.schedule import forecast_limit, retirement_start
from backend.planning.timeline import actual_history


def payload(c):
    current = latest_actual(c)
    if c.cases:
        # Keep undated legacy cases in their existing order after dated cases.
        oldest = datetime.min.replace(tzinfo=timezone.utc)
        cases = sorted(c.cases, key=lambda case: case.created_at or oldest, reverse=True)
        c = c.model_copy(update={"cases": cases})
    return dict(client=c,totals=position(current) if current else totals(c.records),
                file_totals={p.id: {**position(p), "retirement_date": retirement_start(p.planning.retirement),
                                    "forecast_limit": forecast_limit(p.as_of)} for p in c.plans},
                actual_history=actual_history(c.plans))

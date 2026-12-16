from .finance import cents, investment_positions
from .projection import BALANCE_TYPES, Projection, category, point, summarise
from .schedule import add_months, years_between
from collections import defaultdict


def opening_balances(file):
    groups = {r.id: key for r in file.records if (key := category(r))}
    if not groups:
        return None
    amounts, _ = investment_positions(file.records)
    return summarise({rid: amounts[rid] for rid in groups}, groups)


def age_on(file, day):
    birth = file.planning.retirement.date_of_birth
    return int(years_between(birth, day)) if birth and day >= birth else None


def actual_history(files):
    by_date = {}
    for file in files:
        if file.kind != "Actual" or file.as_of is None:
            continue
        balances = opening_balances(file)
        if balances is not None:
            by_date[file.as_of] = {**point(file.as_of, balances), "file_id": file.id, "name": file.name,
                                   "age": age_on(file, file.as_of)}
    return [by_date[day] for day in sorted(by_date)]


def project(file, records=None, through=None, *, require_super_return=False):
    from .finance import ZERO

    records = file.records if records is None else records
    if not file.as_of or not records or (through and through < file.as_of):
        return dict(points=[], positions={}, events=[], missing=[], interest={}, extra=ZERO,
                    invested=ZERO, contribution_value=ZERO, accrued_interest={})
    end = through if through is not None else add_months(file.as_of, file.years * 12)
    return Projection(file, records, end, require_super_return=require_super_return).run()


def nominal_forecast(file, through=None):
    run = project(file, through=through, require_super_return=through is not None)
    events = iter(run["events"])
    event = next(events, None)
    for pt in run["points"]:
        totals = defaultdict(int)
        while event and event["date"] <= pt["date"]:
            amount = event["amount"]
            key = event["kind"]
            totals[key] = None if amount is None or totals[key] is None else totals[key]+amount
            event = next(events, None)
        pt["drivers"] = dict(totals)
    return run["points"]


def with_purchasing_power(file, points):
    rate = file.planning.retirement.inflation_pct
    for pt in points:
        pt["age"] = age_on(file, pt["date"])
        factor = (1 + rate / 100) ** years_between(file.as_of, pt["date"]) if rate is not None else None
        for key in ("assets", "worth", "super"):
            value = pt[key]
            pt["real_" + key] = cents(value / factor) if factor is not None and value is not None else None
    return points


def forecast(file, through=None):
    return with_purchasing_power(file, nominal_forecast(file, through))


def baseline(actual, hold_flat=True, through=None):
    file = actual.model_copy(deep=True)
    file.kind = "Plan"
    file.years = 1
    file.invest = file.mortgage = 0
    file.return_rate = None
    unknown_cash = False
    for r in file.records:
        if r.kind == "Cash" and r.subtype in ("Savings account", "Term deposit") and r.rate is None:
            unknown_cash = True
        if r.is_investment_account or r.kind not in ("Investments", "Property", "Super", "Other asset"):
            continue
        if r.details.growth_rate is None and not (r.subtype == "Bonds" and r.maturity):
            if hold_flat:
                r.details.growth_rate = 0
            elif r.details.return_basis is None:
                # Signal an unconfirmed growth rate while preserving dated distributions.
                r.details.return_basis = "Price growth plus distributions"
    points = nominal_forecast(file, through)
    if unknown_cash:
        for pt in points[1:]:
            pt["cash"] = pt["assets"] = pt["worth"] = None
    return with_purchasing_power(file, points)

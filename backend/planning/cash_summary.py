"""Cash crossing the client's liquid accounts during a dated reporting window."""
from datetime import date, timedelta

from .finance import ZERO, attributed, cash_amount, cents
from .movements import is_cash
from .schedule import add_months
from .timeline import project


def actual_payment_dates(record):
    details = record.details
    dates = set(details.settled_dates)
    if details.evidence_status not in ("Estimate", "Assumption", "Pending") and record.frequency == "Once":
        # A one-off receipt or payment can be entered directly from a statement.
        if details.first_payment_date:
            return {details.first_payment_date}
        elif details.evidence_status == "Statement" and not dates:
            dates.add(record.as_of)
    return dates


class PeriodTotals:
    def __init__(self):
        self.values = dict.fromkeys(("inflow", "outflow", "interest_received", "interest_paid"))
        self.unknown = set()
        self.notes = []

    def add(self, key, amount):
        if amount is None:
            self.unknown.add(key)
        else:
            self.values[key] = (self.values[key] or ZERO) + amount

    def entry(self, direction, amount, interest=False):
        self.add(direction, amount)
        if interest:
            self.add("interest_received" if direction == "inflow" else "interest_paid", amount)

    def transfer(self, source_cash, target_cash, amount, fee, interest=False):
        # Movement amounts and fees are already the client's transaction-date AUD.
        if source_cash != target_cash:
            self.entry("inflow" if target_cash else "outflow", amount, interest)
        if fee and (source_cash or target_cash):
            self.add("outflow", fee)

    def finish(self):
        values = {k: None if k in self.unknown else cents(v) for k, v in self.values.items()}
        incoming, outgoing = values["inflow"], values["outflow"]
        values["net"] = None if incoming is None or outgoing is None else incoming - outgoing
        return values


def interest_flow(record):
    return record is not None and record.subtype in ("Interest", "Loan interest")


def actual_period(file, start, end, result):
    records = {r.id: r for r in file.records}
    # A linked full repayment already contains its interest component.
    repayments = {(r.details.linked_asset_id or r.related, day) for r in file.records
                  if r.subtype == "Loan repayments" for day in actual_payment_dates(r)}
    for event in file.events:
        flow = records.get(event.flow_record_id)
        if flow and flow.subtype == "Loan repayments":
            repayments.add((flow.details.linked_asset_id or flow.related, event.date))
    posted = set()
    for event in file.events:
        if not start <= event.date <= end:
            continue
        flow = records.get(event.flow_record_id)
        posted.add((event.flow_record_id, event.date))
        loan = (flow.details.linked_asset_id or flow.related) if flow else None
        if flow and flow.subtype == "Loan interest" and loan and (loan, event.date) in repayments:
            result.add("interest_paid", event.amount)
            if event.fee:
                result.add("outflow", event.fee)
        else:
            result.transfer(is_cash(records.get(event.source_id)), is_cash(records.get(event.target_id)),
                            event.amount, event.fee, interest_flow(flow))
    for r in file.records:
        if (r.kind == "Super" and r.details.personal_contribution and r.details.evidence_status == "Statement"
                and r.details.contribution_received_date and start <= r.details.contribution_received_date <= end
                and is_cash(records.get(r.details.payment_account_id))):
            result.entry("outflow", attributed(r, r.details.personal_contribution))
        if r.kind not in ("Income", "Expense") or r.subtype == "Credit card purchase":
            continue
        direction = "inflow" if r.kind == "Income" else "outflow"
        for day in actual_payment_dates(r):
            if not start <= day <= end or (r.id, day) in posted:
                continue
            value = cash_amount(r)
            loan = r.details.linked_asset_id or r.related
            if r.subtype == "Loan interest" and loan and (loan, day) in repayments:
                result.add("interest_paid", value)
            else:
                result.entry(direction, value, interest_flow(r))


def projected_period(file, end, result):
    records = {r.id: r for r in file.records}
    run = project(file, through=end)
    manually_settled = set()
    for event in run["events"]:
        kind = event["kind"]
        r = records.get(event["record_id"])
        if interest_flow(r):
            manually_settled.add(r.details.linked_asset_id or r.related)
        interest = kind in ("Interest income", "Bond coupon", "Loan interest") or interest_flow(r)
        result.transfer(event["source_cash"], event["target_cash"], event["amount"], event["fee"], interest)
        if kind == "Loan repayment (split pending)":
            result.add("interest_paid", None)
    # Explicit budgets with no due date inside the window contribute zero.
    for r in file.records:
        if r.kind in ("Income", "Expense"):
            result.entry("inflow" if r.kind == "Income" else "outflow", ZERO, interest_flow(r))
        if r.kind == "Cash" and r.rate is not None:
            result.add("interest_received", ZERO)
        elif r.kind == "Cash" and r.subtype in ("Savings account", "Term deposit"):
            result.notes.append(f"{r.name}: add an interest rate to project receipts from this account.")
            if r.id not in manually_settled and (r.subtype != "Term deposit" or not r.maturity or r.maturity <= end or
                                                 r.details.interest_frequency not in (None, "At maturity")):
                result.entry("inflow", None, interest=True)
        if r.kind == "Loan" and r.rate == ZERO:
            result.add("interest_paid", ZERO)
        elif r.kind == "Loan" and r.rate is None:
            result.notes.append(f"{r.name}: add the loan rate to calculate the interest component.")
            if r.id not in manually_settled:
                result.add("interest_paid", None)
    result.notes.extend(note for note in run["missing"] if "interest split" in note)


def cash_summary(file, months):
    result = PeriodTotals()
    if not file.as_of:
        return dict(start=None, end=None, **result.finish())
    if file.kind == "Actual":
        end = file.as_of
        start = add_months(end, -months) + timedelta(days=1) if (end.year-1)*12 + end.month > months else date.min
        actual_period(file, start, end, result)
    else:
        start = min(file.as_of, date.max - timedelta(days=1)) + timedelta(days=1)
        end = add_months(file.as_of, min(months, 12 * file.years))
        projected_period(file, end, result)
    for kind, direction, interest in [("Income", "inflow", "interest_received"), ("Expense", "outflow", "interest_paid")]:
        if kind in file.confirmed_empty_groups:
            result.add(direction, ZERO)
            result.add(interest, ZERO)
    return dict(start=start, end=end, notes=result.notes, **result.finish())

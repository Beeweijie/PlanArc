from decimal import Decimal as D, InvalidOperation, ROUND_HALF_UP, localcontext

from backend.domain.models import Record
from .schedule import PER_YEAR, as_date, occurrences
from datetime import timedelta

ASSETS = ("Property", "Cash", "Investments", "Super", "Other asset")
FREQUENCIES = PER_YEAR
ZERO = D(0)
CENT = D(".01")


def cents(amount):
    if amount is None:
        return None
    with localcontext() as context:
        context.prec = max(context.prec, amount.adjusted() + 4)
        return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def report_money(value):
    if value is None:
        return None
    value = D(value)
    with localcontext() as context:
        context.prec = max(context.prec, value.adjusted() + 4)
        return round(value, 2)


def number(record, key, default=None):
    value = record.details.get(key)
    if value in (None, ""):
        return default
    try:
        parsed = D(str(value))
        return parsed if parsed.is_finite() else None
    except (InvalidOperation, ValueError):
        return None


def personal_factor(record):
    data = record.details
    foreign = (data.get("currency") or "AUD").upper() != "AUD"
    fx = number(record, "fx_rate") if foreign else D(1)
    if foreign and not data.get("fx_date"):
        return None
    whole = data.get("ownership_basis") == "Whole asset" or (
        data.get("ownership_type") == "Joint" and data.get("ownership_basis") != "Personal amount")
    if not data.get("ownership_basis") and data.get("ownership_pct") not in (None, ""):
        whole = True
    share = number(record, "ownership_pct") if whole else D(100)
    if fx is None or fx <= 0 or share is None or not 0 <= share <= 100:
        return None
    return fx * share / 100


def attributed(record, amount):
    factor = personal_factor(record)
    return None if amount is None or factor is None else amount * factor


def personal_amount(record):
    value = record.amount
    if record.kind == "Loan" and value is not None:
        value += (record.details.accrued_interest or ZERO) + (record.details.unpaid_fees or ZERO)
    if record.kind == "Investments" and record.details.price_basis == "Clean":
        accrued = record.details.accrued_interest
        value = None if accrued is None or value is None else value + accrued
    return cents(attributed(record, value))


def cash_amount(record):
    """Per-occurrence personal AUD cash amount, including known payroll deductions."""
    details = record.details
    net = number(record, "net_amount")
    if net is None and record.subtype == "Self-employment":
        net = number(record, "personal_drawings")
    if net is None and record.kind == "Income" and details.get("amount_basis") == "Gross":
        gross = number(record, "gross_amount", record.amount)
        withheld = number(record, "tax_withheld")
        if gross is None or withheld is None:
            return None
        net = gross - withheld - number(record, "salary_sacrifice", ZERO) - number(record, "other_deductions", ZERO)
    return cents(attributed(record, record.amount if net is None else net))


def investment_positions(records):
    """Split each account's value between dated holdings and its unclassified balance."""
    amounts = {r.id: personal_amount(r) for r in records}
    accounts = {}
    members = {}
    for record in records:
        if record.details.investment_account_id:
            members.setdefault(record.details.investment_account_id, []).append(record)
    for account in records:
        if not account.is_investment_account:
            continue
        holdings = members.get(account.id, [])
        by_holdings = account.details.valuation_method == "Holdings total"
        statement = None if by_holdings else amounts[account.id]
        classified = ZERO
        pending_ids = []
        for holding in holdings:
            value = amounts[holding.id]
            if value is None or holding.as_of != account.as_of:
                pending_ids.append(holding.id)
                # A dated statement already covers the holding's unknown share.
                amounts[holding.id] = ZERO if statement is not None else None
            else:
                classified += value
        difference = None if statement is None else statement - classified
        if by_holdings:
            remainder = ZERO if holdings else None
            total = classified if holdings and not pending_ids else None
            status = "Holdings valued" if total is not None else "Holdings pending"
        elif difference is None:
            remainder = total = None
            status = "Statement pending"
        elif difference < ZERO:
            remainder = total = None
            status = "Review discrepancy"
        else:
            remainder, total = difference, statement
            status = "Reconciled" if difference == ZERO and not pending_ids else "Breakdown pending"
        amounts[account.id] = remainder
        accounts[account.id] = dict(statement=statement, classified=classified, difference=difference,
                                    total=total, status=status, pending_ids=pending_ids)
    return amounts, accounts


def monthly_cash(record, as_of):
    amount = cash_amount(record)
    start, end = (as_date(record.details.get(key)) for key in ("start_date", "end_date"))
    if as_of and ((start and as_of < start) or (end and as_of > end)):
        return ZERO
    if amount is None:
        return None
    if record.frequency in PER_YEAR:
        return amount * PER_YEAR[record.frequency] / 12
    when = as_of or record.as_of
    if record.frequency == "Once":
        dates = [record.details.get("first_payment_date") or start or record.as_of]
    else:
        dates = record.details.get("custom_dates") or []
    return amount * sum(1 for d in {as_date(v) for v in dates} if d and (d.year, d.month) == (when.year, when.month))


def totals(records: list[Record], as_of=None, confirmed_empty_groups=()):
    amounts, accounts = investment_positions(records)
    amounts.update({r.id: monthly_cash(r, as_of) for r in records if r.kind in ("Income", "Expense")})
    # Statement splits on a dated repayment are already in its gross cash amount.
    repayments = {}
    for r in records:
        if r.kind == "Expense" and r.subtype == "Loan repayments":
            repayments.setdefault(r.details.linked_asset_id or r.related, []).append(r)
    for r in records:
        if r.kind != "Expense" or r.subtype != "Loan interest" or r.frequency != "Once":
            continue
        day = r.details.first_payment_date or r.details.start_date or r.as_of
        loan = r.details.linked_asset_id or r.related
        for payment in repayments.get(loan, []) if loan else []:
            d = payment.details
            if (d.start_date and day < d.start_date) or (d.end_date and day > d.end_date):
                continue
            if day in d.settled_dates or (day.toordinal() > 1 and any(occurrences(
                    day-timedelta(days=1), day, payment.frequency,
                    d.first_payment_date or d.start_date or payment.as_of, d.custom_dates))):
                amounts[r.id] = ZERO
                break
    pending_ids = {rid for account in accounts.values() for rid in account["pending_ids"]}
    buckets = dict.fromkeys((*ASSETS, "Loan", "Income", "Expense"), ZERO)
    liquid = reserve = withdrawable = ZERO
    cash_accounts = {}
    available_known = True
    for record in records:
        value = amounts[record.id] or ZERO
        buckets[record.kind] = buckets.get(record.kind, ZERO) + value
        if record.kind == "Cash" and record.subtype != "Term deposit":
            liquid += value
            accessible = attributed(record, number(record, "available_balance", record.amount))
            set_aside = attributed(record, record.reserved)
            known = accessible is not None and set_aside is not None and record.id not in pending_ids
            available_known &= known
            cash_accounts[record.id] = dict(balance=None if record.id in pending_ids else amounts[record.id],
                                            reserved=cents(set_aside), available=cents(accessible-set_aside) if known else None)
            withdrawable += accessible or ZERO
            reserve += attributed(record, record.reserved) or ZERO
    ready = all((kind in confirmed_empty_groups or any(r.kind == kind for r in records)) and
                all(amounts[r.id] is not None for r in records if r.kind == kind)
                for kind in ("Income", "Expense"))
    mix = {k: v for k, v in buckets.items() if k not in ("Loan", "Income", "Expense")}
    assets = sum(mix.values(), ZERO)
    return dict(cash_flow_ready=ready, incomplete_assets=any(amounts[r.id] is None for r in records if r.kind in mix),
                incomplete_debt=any(amounts[r.id] is None for r in records if r.kind == "Loan"),
                record_amounts=amounts, investment_accounts=accounts, assets=assets, debt=buckets["Loan"], worth=assets - buckets["Loan"],
                cash=liquid, reserve=reserve, cash_accounts=cash_accounts,
                available_cash=cents(withdrawable-reserve) if available_known else None, income=buckets["Income"],
                expense=buckets["Expense"], surplus=buckets["Income"]-buckets["Expense"], mix=mix)


def scheduled_payment(balance, period_rate, periods):
    if not period_rate:
        return balance / periods
    return balance * period_rate / (1 - (1 + period_rate) ** -periods)


def simulated_interest(balance, rate, months, horizon, extra):
    payment = scheduled_payment(balance, rate, months)
    interest = ZERO
    for _ in range(min(months, horizon)):
        if balance <= 0:
            break
        accrued = balance * rate
        interest += accrued
        balance = max(ZERO, balance + accrued - payment - extra)
    return interest


def monthly_investment_growth(annual_rate):
    return (1 + annual_rate / 100) ** (D(1) / 12)


def linked_loan(plan, records):
    loans = [r for r in records if r.kind == "Loan"]
    if plan.loan_id:
        return next((r for r in loans if r.id == plan.loan_id), None)
    return loans[0] if len(loans) == 1 else None


def position(file):
    return totals(file.records, file.as_of, file.confirmed_empty_groups)

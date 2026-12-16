"""Dated withdrawals, pension income and retirement spending coverage."""
from collections import defaultdict
from datetime import timedelta
from decimal import Decimal as D

from . import finance, timeline
from .finance import ZERO, report_money as money
from .pension_check import single_homeowner_check
from .schedule import add_months, occurrences, payment_count, retirement_start, years_between

ONE = D(1)
HUNDRED = D(100)


def scheduled_retirement_receipts(file, start, end):
    """Read the payment instructions independently of the retirement spending model."""
    sums = {}
    linked_funds = set()
    def add(key, value):
        previous = sums.get(key, ZERO)
        sums[key] = None if previous is None or value is None else previous + value

    for r in file.records:
        if r.kind != "Income" or r.subtype not in ("Government payments", "Super pension"):
            continue
        count = payment_count(r, start + timedelta(days=1), end)
        if not count:
            continue
        amount = finance.cash_amount(r)
        if r.subtype == "Super pension":
            linked_funds.add(r.details.super_account_id)
        add("government" if r.subtype == "Government payments" else "super_draw",
            None if amount is None else amount * count)
    for r in file.records:
        d = r.details
        if r.kind != "Super" or d.drawdown_amount is None:
            continue
        lower = max(start, d.start_date-timedelta(days=1)) if d.start_date and d.start_date > start else start
        upper = min(end, d.end_date or end)
        count = sum(1 for _ in occurrences(lower, upper, d.drawdown_frequency or "Monthly",
                    d.first_payment_date or d.start_date or file.as_of, d.custom_dates))
        if count:
            amount = finance.attributed(r, d.drawdown_amount)
            add("super_draw", None if amount is None or r.id in linked_funds else amount*count)
    return {key: money(value) for key,value in sums.items()}


def retirement_report(file):
    settings = file.planning.retirement
    start = retirement_start(settings)
    basis = file.as_of
    issues = []
    report = dict(retirement_date=start, basis_date=basis, horizon_end=None, real_rate_pct=None,
                  target_nominal=None, external_income=None, required_draw=None, target_capital=None,
                  opening_capital=None, closing_capital=None, lifetime_shortfall=None, first_shortfall_date=None,
                  terminal_gap=None, rows=[], accounts=[], issues=issues, first_year=None,
                  pension_check=single_homeowner_check(file))
    for value, message in [(basis, "Enter the file's balance date."), (start, "Enter a retirement date or a birth date and retirement age."),
                           (settings.years, "Set the number of retirement years."), (settings.annual_target, "Enter the annual spending target in today's AUD."),
                           (settings.inflation_pct, "Enter the annual inflation assumption."), (settings.net_return_pct, "Enter the annual net nominal return.")]:
        if value is None:
            issues.append(message)
    if basis and start and start < basis:
        issues.append("For an existing retirement, use the file's balance date as the projection start.")
    if start and settings.years and start.year + settings.years >= 9999:
        issues.append("The projection end exceeds the supported calendar.")
    if basis and start and start.year - basis.year > 120:
        issues.append("Choose a retirement start within 120 years of the file's balance date.")
    if issues:
        return report
    years = settings.years
    end = add_months(start, 12 * years)
    report["horizon_end"] = end
    inflation = ONE + settings.inflation_pct / HUNDRED
    real_growth = (ONE + settings.net_return_pct / HUNDRED) / inflation
    inflation_to_start = inflation ** years_between(basis, start)
    report["real_rate_pct"] = round((real_growth - ONE) * HUNDRED, 4)
    spend = settings.annual_target * inflation_to_start
    def goal_budget(year):
        return sum((goal.annual_amount for goal in settings.goals if goal.active(year)), ZERO)

    first_extras = goal_budget(1) + (settings.one_off or ZERO)
    report["target_nominal"] = money(spend + first_extras * inflation_to_start)
    if not settings.income_reviewed:
        issues.append("Confirm the retirement income schedule, including a confirmed zero.")
    government_lines = [line for line in settings.income_sources if line.kind == "Government payment"]
    if settings.pension_status == "Pending":
        issues.append("Confirm the government payment assumption.")
    elif settings.pension_status == "Verified payment" and (not settings.pension_assessed_on or not settings.evidence.strip()):
        issues.append("Add the benefit assessment date and evidence for the verified government payment.")
    if settings.pension_status in ("Scenario assumption", "Verified payment") and not government_lines:
        issues.append("Enter the government payment amount in the income schedule.")
    if government_lines and settings.pension_status == "No payment assumed":
        issues.append("Resolve the government payment entries against the selected benefit status.")
    if issues:
        return report

    # Each flow is in first retirement-year dollars. The rate is after fees,
    # tax and inflation. Nominal display amounts are re-indexed for each year.
    flows = []
    governments = []
    for index in range(years):
        index_factor = inflation ** index
        income = government = ZERO
        for line in settings.income_sources:
            if line.from_year <= index + 1 <= (line.to_year or years):
                receipt = line.annual_net if line.indexed else line.annual_net / index_factor
                income += receipt
                if line.kind == "Government payment":
                    government += receipt
        governments.append(government)
        extra = goal_budget(index + 1)
        if index == 0:
            extra += settings.one_off or ZERO
        cost = spend + extra * inflation_to_start
        flows.append((income, cost))
    report["external_income"] = money(flows[0][0])
    report["required_draw"] = money(max(ZERO, flows[0][1] - flows[0][0]))
    reserve = (settings.cash_reserve or ZERO) * inflation_to_start
    terminal = (settings.terminal_target or ZERO) * inflation_to_start
    needed = max(terminal, reserve)
    for income, cost in reversed(flows):
        needed = max(reserve, (needed + cost - income) / real_growth)
    report["target_capital"] = money(needed / inflation_to_start)
    if not settings.funding_reviewed:
        issues.append("Confirm the funding accounts and withdrawal order, including a confirmed empty list.")
        return report
    records = {record.id: record for record in file.records}
    balances = {}
    minimums = {}
    access = {}
    projected = None
    opening_values, account_summaries = finance.investment_positions(file.records)
    selected = {entry.record_id for entry in settings.funding_accounts}
    for account in settings.funding_accounts:
        record = records.get(account.record_id)
        if not record or record.kind not in ("Cash", "Investments", "Super"):
            issues.append("A selected funding account is unavailable. Update the withdrawal order.")
            continue
        parent = record.details.investment_account_id
        if parent in selected:
            issues.append(f"{record.name} is already included in its selected investment account. Choose the account or its holdings.")
            continue
        opened = account.at_retirement
        if opened is None:
            if start == basis:
                opened = account_summaries[record.id]["total"] if record.is_investment_account else opening_values[record.id]
                if parent and record.id in account_summaries[parent]["pending_ids"]:
                    opened = None
            else:
                if projected is None:
                    run = timeline.project(file, through=start, require_super_return=True)
                    projected = run["positions"]
                    if run["points"] and run["points"][-1]["cash"] is None:
                        projected = {rid: (None if rid in records and records[rid].kind == "Cash"
                                     and records[rid].subtype != "Term deposit" else value)
                                     for rid, value in projected.items()}
                opened = projected.get(record.id)
                if record.is_investment_account:
                    parts = [opened, *(projected.get(r.id) for r in file.records if r.details.investment_account_id == record.id)]
                    opened = None if None in parts else sum(parts, ZERO)
                elif parent and record.id in account_summaries[parent]["pending_ids"]:
                    opened = None
        if opened is None or opened < ZERO:
            issues.append(f"{record.name}: enter a verified retirement opening balance.")
            continue
        release = account.access_date or (record.details.pension_access_date if record.kind == "Super" else None)
        if record.kind == "Super" and release is None:
            issues.append(f"{record.name}: confirm the super release date.")
        if record.subtype == "Term deposit" and release is None:
            release = record.maturity
            if release is None:
                issues.append(f"{record.name}: confirm when the term deposit becomes available.")
        if record.subtype == "Account-based pension" and account.minimum_draw_pct is None and record.details.minimum_drawdown is None:
            issues.append(f"{record.name}: confirm the applicable pension minimum.")
        balances[record.id] = opened
        access[record.id] = release
        minimums[record.id] = (account.minimum_draw_pct, record.details.minimum_drawdown)
        report["accounts"].append(dict(id=record.id, name=record.name, opening=money(opened), available_from=release))
    if issues:
        return report
    opening = sum(balances.values(), ZERO)
    report["opening_capital"] = money(opening)
    super_ids = [rid for rid in balances if records[rid].kind == "Super"]
    opening_super = sum((balances[rid] for rid in super_ids), ZERO)
    report["opening_super_today"] = money(opening_super / inflation_to_start)
    report["has_super_funding"] = bool(super_ids)
    report["super_depleted_date"] = start if super_ids and not opening_super else None
    total_gap = ZERO
    # Mandatory and planned withdrawals beyond spending accumulate in a separate cash
    # balance. This preserves capital when funds move between accounts.
    cash = ZERO
    for index, (income, cost) in enumerate(flows):
        payment_day = add_months(start, 12 * (index + 1))
        factor = inflation ** index
        cash *= real_growth
        before = balances.copy()
        draws = defaultdict(lambda: ZERO)
        for rid in balances:
            balances[rid] *= real_growth
            if access[rid] and access[rid] > payment_day:
                continue
            pct, amount = minimums[rid]
            minimum = before[rid] * pct / HUNDRED if pct is not None else (amount or ZERO) / factor
            draw = min(balances[rid], minimum)
            balances[rid] -= draw
            draws[rid] += draw
            cash += draw
        # A fixed annual Super instruction is in balance-date dollars. Minimums
        # count toward it. Released accounts are drawn in the adviser's order.
        if settings.annual_super_draw is not None:
            remaining = settings.annual_super_draw * inflation_to_start - sum((draws[rid] for rid in super_ids), ZERO)
            for rid in super_ids:
                if remaining <= ZERO:
                    break
                if access[rid] and access[rid] > payment_day:
                    continue
                draw = min(balances[rid], remaining)
                balances[rid] -= draw
                draws[rid] += draw
                cash += draw
                remaining -= draw
        prepaid_super = sum((draws[rid] for rid in super_ids), ZERO)
        prepaid_total = sum(draws.values(), ZERO)
        deficit = max(ZERO, cost - income)
        cash += max(ZERO, income - cost)
        # Protect the household reserve across available cash accounts exactly once.
        cash_ids = [rid for rid in balances if records[rid].kind == "Cash" and (not access[rid] or access[rid] <= payment_day)]
        available_cash = cash + sum((balances[rid] for rid in cash_ids), ZERO)
        from_cash = min(deficit, cash, max(ZERO, available_cash - reserve))
        cash -= from_cash
        deficit -= from_cash
        available_cash -= from_cash
        for rid in balances:
            if settings.annual_super_draw is not None and rid in super_ids:
                continue
            if access[rid] and access[rid] > payment_day:
                continue
            available = balances[rid]
            if rid in cash_ids:
                available = min(available, max(ZERO, available_cash - reserve))
            draw = min(deficit, available)
            balances[rid] -= draw
            deficit -= draw
            draws[rid] += draw
            if rid in cash_ids:
                available_cash -= draw
        total_gap += deficit / inflation_to_start
        if deficit and report["first_shortfall_date"] is None:
            report["first_shortfall_date"] = payment_day
        ending = cash + sum(balances.values(), ZERO)
        super_balance = sum((balances[rid] for rid in super_ids), ZERO)
        if super_ids and not super_balance and report["super_depleted_date"] is None:
            report["super_depleted_date"] = payment_day
        # Attribute spending to current income first. Pool minimum draws proportionally
        # before using carried cash. Any unspent distribution stays out of the bars.
        super_drawn = sum((draws[rid] for rid in super_ids), ZERO)
        super_spent = super_drawn - prepaid_super
        if prepaid_total:
            super_spent += min(from_cash, prepaid_total) * prepaid_super / prepaid_total
        income_spent = min(income, cost)
        government_spent = income_spent * governments[index] / income if income else ZERO
        # Round cumulative boundaries so all segments add to the displayed funded total.
        govt = money(government_spent * factor)
        income_part = money(income_spent * factor)
        with_super = money((income_spent + super_spent) * factor)
        covered = money(cost * factor) - money(deficit * factor)
        with_super = min(with_super, covered)
        income_part = min(income_part, with_super)
        govt = min(govt, income_part)
        report["rows"].append(dict(year=index + 1, date=payment_day, income=money(income * factor), target=money(cost * factor),
            spending_price_factor=inflation_to_start * factor,
            base_budget_today=money(settings.annual_target), goals_today=money(goal_budget(index + 1)),
            one_off_today=money((settings.one_off or ZERO) if index == 0 else ZERO),
            withdrawals=money(sum(draws.values(), ZERO) * factor), gap=money(deficit * factor),
            super_closing_today=money(super_balance / inflation_to_start),
            closing_by_account={rid: money(balance * factor) for rid, balance in balances.items()},
            spending_sources=dict(government=govt, other_income=income_part-govt,
                                  super=with_super-income_part, other_funds=covered-with_super),
            closing_today=money(ending / inflation_to_start), cash_carried=money(cash * factor),
            draws={rid: money(value * factor) for rid, value in draws.items() if value}))
    for account in report["accounts"]:
        account["closing_today"] = money(balances[account["id"]] / inflation_to_start)
    report["closing_capital"] = report["rows"][-1]["closing_today"]
    first = report["rows"][0]
    government = sum((line.annual_net for line in government_lines if line.from_year == 1), ZERO)
    super_opening = sum((row["opening"] for row in report["accounts"] if records[row["id"]].kind == "Super"), ZERO)
    super_draw = sum((amount for rid, amount in first["draws"].items() if records[rid].kind == "Super"), ZERO)
    report["first_year"] = dict(super_opening=money(super_opening), government=money(government),
                                other_income=money(first["income"]-government), super_draw=money(super_draw),
                                other_draw=money(first["withdrawals"]-super_draw), gap=first["gap"],
                                funded_spending=money(first["target"]-first["gap"]), target=first["target"])
    report["recorded_payments"] = scheduled_retirement_receipts(file, start, first["date"])
    report["terminal_gap"] = money(max(ZERO, terminal - ending) / inflation_to_start)
    report["lifetime_shortfall"] = money(total_gap)
    return report

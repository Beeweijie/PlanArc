"""An editable, fictional Australian retirement review with reconciled statements."""
from datetime import date
from decimal import Decimal as D

from backend.domain.snapshots import sync_current_position
from backend.domain.models import Client, Note, Record, Scenario
from backend.domain.planning_models import PlanningInputs, RetirementInputs, TaxInputs
from backend.planning.schedule import occurrences


def review_file(day, earlier=False, travel=False):
    records = []
    def add(rid, kind, subtype, name, amount, *, frequency="Monthly", rate=None,
            reserved=0, maturity=None, years=None, units=None, price=None, notes="", **details):
        evidence = dict(holder="Taylor Morgan", ownership_type="Sole", ownership_basis="Personal amount",
                        ownership_pct=100, currency="AUD", evidence_status="Statement",
                        verified_on=day, evidence_reference=f"Fictional review pack / {rid} / {day}")
        evidence.update(details)
        records.append(Record(id=rid, kind=kind, subtype=subtype, name=name, amount=amount, as_of=day,
                              source="Fictional adviser review pack", frequency=frequency, rate=rate,
                              reserved=reserved, maturity=maturity, years=years, units=units, price=price,
                              notes=notes, details=evidence))

    def flow(rid, kind, subtype, name, amount, frequency, first, **details):
        settled = list(occurrences(date(2026, 9, 19), day, frequency, date.fromisoformat(first)))
        add(rid, kind, subtype, name, amount, frequency=frequency, start_date=details.pop("start_date", first),
            first_payment_date=first, settled_dates=[d for d in settled if d >= date.fromisoformat(first)],
            payment_account_id=details.pop("payment_account_id", "everyday"), **details)

    daily = dict(rate_basis="Nominal", interest_basis="Daily", day_count=365,
                 interest_frequency="Monthly", annual_fee=0, accrued_interest=0)
    everyday = D("12145.19") if earlier else D(12000)
    add("everyday", "Cash", "Transaction account", "Everyday spending account", everyday,
        rate=0, available_balance=everyday, **daily)
    savings = 17000 if earlier else 18000
    add("savings", "Cash", "Savings account", "Emergency savings", savings, rate=4,
        available_balance=savings, reserved=10000, rate_type="Variable", **daily)
    add("offset", "Cash", "Mortgage offset", "Home loan offset", 15000, rate=0, available_balance=15000,
        offset_pct=100, offset_start_date="2024-07-01", linked_asset_id="mortgage", **daily)
    add("term", "Cash", "Term deposit", "Six-month term deposit", 20000, rate=4.2,
        maturity="2027-03-31", start_date="2026-09-30", rate_type="Fixed", rate_basis="Nominal",
        interest_frequency="At maturity", interest_basis="Daily", day_count=365,
        accrued_interest=round(D(20000)*D(".042")*(day-date(2026, 9, 30)).days/365, 2),
        maturity_action="Pay to bank", payment_account_id="savings",
        early_withdrawal_terms="31 days' notice with an interest adjustment; no early release scheduled.")
    add("wallet", "Cash", "Cash on hand", "Cash at home", 500, available_balance=500)
    add("broker", "Investments", "Investment account", "Personal investment account", 75000,
        valuation_method="Statement total", holding_account="Harbour Brokerage • 1042",
        notes="Statement includes four holdings and settlement cash.")
    add("settlement", "Cash", "Brokerage cash", "Broker settlement cash", 5000,
        rate=0, available_balance=5000, investment_account_id="broker", **daily)
    for rid, subtype, name, units, price, cost, growth in [
        ("shares", "Shares", "Australian listed shares", 500, 40, 17600, 4),
        ("etf", "Exchange-traded fund", "Global equity index ETF", 250, 100, 21000, 5),
        ("fund", "Managed fund", "Diversified managed fund", 7500, 2, 14000, 3),
        ("bond", "Bonds", "Fixed-rate bond", 100, 100, 10000, 0),
    ]:
        terms = (dict(face_value=100, coupon_rate=4, price_basis="Dirty", accrued_interest=0,
                      payment_frequency="Half-yearly", first_payment_date="2026-09-30", maturity="2028-09-30")
                 if rid == "bond" else dict(return_basis="Total return", distribution_mode="Reinvest"))
        add(rid, "Investments", subtype, name, units*price, units=units, price=price,
            investment_account_id="broker", growth_rate=growth, cost_base=cost, payment_account_id="settlement",
            cost_lots=[dict(acquired="2024-09-30", units=units, cost=cost, fees=0, evidence="Demo contract note")],
            assumption_source="Adviser scenario. Total returns include retained distributions; bond coupons settle in cash.",
            **terms)
    add("home", "Property", "Owner occupied", "Principal residence", 755000 if earlier else 760000,
        address="Example Street, Melbourne VIC (fictional)", acquired_date="2003-05-01", cost_base=310000,
        capital_improvements=45000, growth_rate=2, property_periods=[dict(use="Owner occupied", start="2003-05-01")],
        assumption_source="Illustrative annual home price growth. No rental or business use.")
    add("vehicle", "Other asset", "Vehicle", "Personal car", 18000, acquired_date="2022-03-01",
        cost_base=30000, growth_rate=-8, liquidity_terms="Private sale estimate, for personal use.")
    add("contents", "Other asset", "Valuables", "Household contents", 4000,
        growth_rate=0, liquidity_terms="Second-hand sale value from a fictional inventory.")
    add("super", "Super", "Account-based pension", "Balanced retirement pension", D("280854.81") if earlier else 280000,
        fund_name="Harbour Super (fictional)", investment_option="Balanced", growth_rate=4,
        return_tax_basis="Net", fees_in_return=True, covered_fees="Investment and administration fees",
        annual_fee=0, annual_insurance=0, pension_access_date="2023-07-01", pension_start_date="2025-07-01",
        minimum_drawdown=14250, release_evidence="Age 65 reached 1 July 2023. Taxed-source account.",
        assumption_source="4% nominal after fund tax and fees. No contributions or separate fees.",
        notes="FY 2026–27 opening balance $285,000 × 5% = $14,250 minimum. Monthly payments are entered once under Income."
              + ("" if earlier else " Since October: $280,854.81 + $1,145.19 net earnings − $2,000 paid = $280,000."))
    add("accumulation", "Super", "Accumulation", "Accumulation and final contributions", 20000,
        fund_name="Harbour Super (fictional)", investment_option="Balanced", growth_rate=4,
        return_tax_basis="Net", fees_in_return=True, covered_fees="Investment and administration fees",
        annual_fee=0, annual_insurance=0, pension_access_date="2023-07-01", fund_tax_rate=15,
        personal_contribution=500, personal_contribution_deduction=300, deduction_acknowledged=True,
        contribution_received_date="2026-09-18", payment_frequency="Once", payment_account_id="everyday",
        release_evidence="Over age 65. An accessible reserve after the pension account.",
        notes="Final employer and salary-sacrifice contributions appear on the linked payslip. "
              "A separate $500 personal contribution includes a $300 acknowledged deduction.")
    add("last-pay", "Income", "Employment", "Final part-time payslip", 4000, frequency="Once",
        start_date="2026-09-18", end_date="2026-09-18", first_payment_date="2026-09-18",
        settled_dates=["2026-09-18"], amount_basis="Gross", gross_amount=4000,
        net_amount=3100, tax_withheld=650, salary_sacrifice=250, employer_super=480,
        other_deductions=0, tax_treatment="Taxable", super_account_id="accumulation", payment_account_id="everyday",
        notes="Gross wages $4,000 less $250 salary sacrifice and $650 withholding = $3,100 banked. No continuing employment.")
    for rid, subtype, name, amount, rate, repayment, extra in [
        ("mortgage", "Principal and interest", "Owner-occupied home loan", D("18482.82") if earlier else 18000,
         5.8, 500, dict(linked_asset_id="home", redraw_available=0)),
        ("personal", "Personal loan", "Unsecured holiday loan", 3082 if earlier else 3000,
         7.2, 100, {}),
        ("card", "Credit card", "Everyday credit card", 1085 if earlier else 1000, 18, 100, dict(credit_limit=5000)),
        ("overdraft", "Overdraft", "Unused overdraft facility", 0, 12, 0, dict(credit_limit=2000)),
    ]:
        add(rid, "Loan", subtype, name, amount, rate=rate, years=4, rate_type="Variable",
            payment_account_id="everyday", payment_frequency="Monthly", payment_amount=repayment,
            first_payment_date="2026-09-25", rate_basis="Nominal", interest_basis="Daily", day_count=365,
            annual_fee=0, accrued_interest=0, unpaid_fees=0,
            loan_uses=[dict(purpose="Private home" if rid=="mortgage" else "Private consumption",
                            private_pct=100, amount=amount, evidence="Demo loan schedule")], **extra)

    # The review dates share the same means-test totals. A change to the
    # recorded payment remains a new adviser assumption until reviewed.
    fortnight = D("849.20")
    withdrawal = 2250 if travel else 2000
    flow("age-income", "Income", "Government payments", "Age Pension", fortnight, "Fortnightly", "2026-09-24",
         gross_amount=fortnight, net_amount=fortnight, amount_basis="Gross", tax_withheld=0,
         taxable_component=D("777.60"), tax_treatment="Taxable",
         notes="Fictional receipt. $71.60 tax-exempt supplements, zero withholding in the scenario.")
    flow("super-income", "Income", "Super pension", "Monthly payment from super", withdrawal, "Monthly",
         "2026-12-25" if travel else "2026-09-25", amount_basis="Gross", gross_amount=withdrawal, net_amount=withdrawal, tax_withheld=0,
         taxable_component=0, tax_treatment="Exempt", super_account_id="super",
         start_date=day if travel else "2026-09-25",
         evidence_status="Assumption" if travel else "Statement")
    flow("savings-credit", "Income", "Interest", "September savings interest", D("54.20"), "Once",
         "2026-09-30", amount_basis="Gross", gross_amount=D("54.20"), tax_withheld=0, tax_treatment="Taxable",
         linked_asset_id="savings", payment_account_id="savings")
    for month, receipt, loan_interest in [(10, "57.75", "20.12"), (11, "57.21", "17.18")]:
        if day.month < month:
            continue
        last = 31 if month == 10 else 30
        flow(f"interest-{month}", "Income", "Interest", f"Savings interest · {month}/2026", D(receipt),
             "Once", f"2026-{month}-{last}", amount_basis="Gross", gross_amount=D(receipt),
             tax_withheld=0, tax_treatment="Taxable", linked_asset_id="savings", payment_account_id="savings")
        flow(f"mortgage-interest-{month}", "Expense", "Loan interest", f"Interest within home repayment · {month}/2026",
             D(loan_interest), "Once", f"2026-{month}-25", linked_asset_id="mortgage",
             deductible_amount=0, deduction_confirmed=True, notes="Included in the $500 payment on the same day.")
        for rid, interest in [("personal", 18), ("card", 15)]:
            flow(f"{rid}-interest-{month}", "Expense", "Loan interest", f"Interest within {rid} repayment · {month}/2026",
                 interest, "Once", f"2026-{month}-25", linked_asset_id=rid, deductible_amount=0,
                 deduction_confirmed=True, notes="Interest component of the dated repayment.")
    for rid, subtype, name, amount in [
        ("living", "Living costs", "Food, utilities and personal spending", 2450),
        ("insurance", "Insurance", "Health, home and car insurance", 380),
        ("rates", "Property expenses", "Council rates and maintenance", 220),
    ]:
        flow(rid, "Expense", subtype, name, amount, "Monthly", "2026-09-25",
             deductible_amount=0, deduction_confirmed=True)
    flow("holiday", "Expense", "Living costs", "Annual leisure and travel budget",
         D("4079.20") if travel else D("1079.20"), "Annually", "2027-03-15",
         start_date="2026-09-24", evidence_status="Assumption", deductible_amount=0, deduction_confirmed=True)
    for rid, amount in [("mortgage", 500), ("personal", 100), ("card", 100)]:
        flow(rid+"-payment", "Expense", "Loan repayments", "Repayment · "+rid, amount,
             "Monthly", "2026-09-25", linked_asset_id=rid, deductible_amount=0, deduction_confirmed=True)
    annual = fortnight*26 + withdrawal*12
    tax = TaxInputs(fy_start=2026, residency="Full-year resident", medicare="Reviewed amount", medicare_amount=0,
                    reviewed=True, eligible_franking=False, net_capital_gain=0, additional_income=0,
                    additional_cash=0, additional_deductions=0, nonrefundable_offsets=0, refundable_offsets=0,
                    other_levies=0, payg_instalments=0,
                    evidence="Illustrative cash and tax assumptions for the demo schedules. Zero Medicare levy assumed. No notice of assessment.")
    retirement = RetirementInputs(date_of_birth="1958-07-01", retirement_age=67, retirement_date=day,
        years=5, annual_target=annual, inflation_pct=2.5, net_return_pct=4, one_off=0,
        terminal_target=0, cash_reserve=0, household="Single; no dependants", housing="Owner-occupied principal home",
        residence="Lifelong Australian resident, living in Australia", pension_status="Scenario assumption",
        pension_assessed_on=day, assessable_assets=462500, assessable_income=D("15182.75"), single_homeowner_check=True,
        evidence=("Sep 2026 normal single homeowner rates. Financial assets $440,500, car and contents $22,000. "
                  "Principal home exempt. Home-secured debt and unsecured consumption debts give no deduction here. "
                  "No other assessable income, gifts, overseas assets or special arrangements. "
                  "Income test ≈ $1,058.72/fn. Assets test $849.20/fn. Fixed payment, zero withholding assumed. "
                  "Bank earnings and bond coupons stay invested. Retirement model uses a five-year horizon, annual "
                  "withdrawals and a 5% modelling floor. Review the actual fund minimum each 1 July."),
        income_reviewed=True, funding_reviewed=True,
        income_sources=[dict(name="Age Pension", kind="Government payment", annual_net=fortnight*26,
                             indexed=False, record_id="age-income")],
        funding_accounts=[dict(record_id="super", minimum_draw_pct=5), dict(record_id="accumulation")])
    return Scenario(id="travel-plan" if travel else "oct-review" if earlier else "dec-review",
                    name="More travel in retirement" if travel else "October retirement review" if earlier else "December retirement review",
                    kind="Plan" if travel else "Actual", as_of=day, copied_from="dec-review" if travel else None,
                    years=1, records=records, planning=PlanningInputs(tax=tax, retirement=retirement),
                    events=[dict(id="savings-transfer", date="2026-10-15", kind="Transfer", amount=500,
                                 source_id="everyday", target_id="savings", tax_treatment="Non-taxable",
                                 note="Internal transfer included in the closing bank balances.")]
                           + ([] if earlier else [dict(id="nov-transfer", date="2026-11-28", kind="Transfer",
                                amount=D("942.79"), source_id="everyday", target_id="savings", tax_treatment="Non-taxable",
                                note="Sweep to savings. Reconciles the October and December bank statements.")]))


def retirement_example():
    current = date(2026, 12, 10)
    client = Client(id="taylor-retirement-demo", name="Taylor Morgan (Demo)",
                    plans=[review_file(date(2026, 10, 31), earlier=True), review_file(current),
                           review_file(current, travel=True)])
    sync_current_position(client)
    return client


def retirement_outlook_example():
    """A 55-year-old compares two spending targets on the same retirement timeline."""
    from backend.samples.wealth_history import review

    actual = review("current-review", "2026-12-10", "Current retirement budget",
                    home=700000, bank=14500, savings=18000, etf=68000, super_balance=240000,
                    mortgage=150000, loan_rate=5, term=10, salary=7200, super_payment=800,
                    living=3600, repayment=1650)
    actual.planning.retirement = RetirementInputs(
        date_of_birth="1971-12-10", retirement_age=65, years=27, annual_target=40500,
        net_return_pct=4, inflation_pct=2.5, income_reviewed=True, funding_reviewed=True,
        pension_status="Scenario assumption",
        income_sources=[dict(name="Age Pension", kind="Government payment", annual_net=19000,
                             from_year=3, indexed=True)],
        funding_accounts=[dict(record_id="super", access_date="2036-12-10"), dict(record_id="etf")],
        evidence="Fictional scenario. The adviser assumes a $19,000 indexed annual payment in first retirement-year dollars from year three. Eligibility and future means tests have not been calculated. The home and cash reserve are excluded from spending funds.")
    plan = actual.model_copy(deep=True, update=dict(id="travel-budget", kind="Plan",
                             name="Retirement with more travel", copied_from=actual.id))
    plan.planning.retirement.annual_target = D(52000)
    meeting = Note(id="retirement-travel-review", title="Travel in the first five years", day=actual.as_of, retirement_age=65,
                   client_question="If I retire at 65, can I spend an extra $10,000 a year travelling for five years?",
                   body="Fictional review. Keep the everyday retirement budget and the home unchanged.",
                   follow_up="Compare a $6,000 annual travel allowance before deciding.",
                   goals=[dict(id="retirement-travel", name="Retirement travel", annual_amount=10000,
                               start_year=1, duration=5)])
    limited = actual.model_copy(deep=True, update=dict(id="five-year-travel", name="Five years of retirement travel",
                                kind="Plan", copied_from=actual.id, copied_version=actual.version, meeting_id=meeting.id))
    limited.planning.retirement.goals = [goal.model_copy(deep=True) for goal in meeting.goals]
    client = Client(id="retirement-outlook-demo", name="Jamie Parker (Retirement Demo)", plans=[actual, plan, limited], meetings=[meeting])
    sync_current_position(client)
    return client

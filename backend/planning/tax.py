"""Personal income tax and super contribution taxes for one financial year."""
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal as D

from . import finance, timeline
from .finance import ZERO, report_money as money
from .schedule import add_months, as_date, occurrences, payment_count

HUNDRED = D(100)
# ATO resident adult scales and general concessional caps, keyed by 1 July year.
SCALES = {2024: (16, 30000), 2025: (16, 30000), 2026: (15, 32500)}


def resident_tax(income, first_rate):
    floors = [(18200, first_rate), (45000, 30), (135000, 37), (190000, 45)]
    result = ZERO
    for index, (floor, rate) in enumerate(floors):
        top = floors[index + 1][0] if index + 1 < len(floors) else income
        result += max(ZERO, min(top, income) - floor) * rate / HUNDRED
    return result


def low_income_offset(income):
    if income <= 37500:
        return D(700)
    if income <= 45000:
        return D(700) - (income - 37500) * D(".05")
    return max(ZERO, D(325) - (income - 45000) * D(".015"))


class FiscalYear:
    def __init__(self, file, fy):
        self.file = file
        self.settings = file.planning.tax
        self.start = date(fy, 7, 1)
        self.end = date(fy + 1, 6, 30)
        self.amounts = defaultdict(lambda: ZERO)
        self.funds = defaultdict(lambda: ZERO)
        self.records = {record.id: record for record in file.records}
        self.issues = {key: [] for key in ("income", "cash", "paid", "rules", "fund", "contributions")}
        self.rows = []
        self.notices = []

    def issue(self, category, message):
        if message not in self.issues[category]:
            self.issues[category].append(message)

    def contains(self, day):
        return day is not None and self.start <= day <= self.end

    def flow(self, record):
        d = record.details
        cash_n = payment_count(record, self.start, self.end)
        # A tax statement attribution date can precede the cash payment.
        tax_n = cash_n
        if d.tax_date:
            if record.frequency == "Once":
                tax_n = int(self.contains(d.tax_date))
            elif cash_n or self.contains(d.tax_date):
                self.issue("income", f"{record.name}: enter a separately dated one-off for the attributed amount.")
        if not cash_n and not tax_n:
            return
        factor = finance.personal_factor(record)
        if factor is None:
            for section in ("income", "paid", "cash"):
                self.issue(section, f"{record.name}: confirm the ownership share and dated AUD exchange rate.")
            return
        if record.kind == "Expense":
            if d.deductible_amount:
                if d.deduction_confirmed:
                    self.amounts["deductions"] += d.deductible_amount * factor * tax_n
                    self.rows.append(dict(name=record.name, kind="Confirmed deduction", amount=money(-d.deductible_amount * factor * tax_n)))
                else:
                    self.issue("income", f"{record.name}: confirm the deductible amount or remove the proposed claim.")
            return
        pay = d.tax_withheld
        gross = d.gross_amount if d.gross_amount is not None else record.amount if d.amount_basis == "Gross" else None
        sacrifice = d.salary_sacrifice or ZERO
        direct_super = (d.employer_super or ZERO) + sacrifice
        if cash_n and d.employer_super_applies and d.employer_super is None:
            self.issue("contributions", f"{record.name}: enter the employer super amount per pay to calculate contributions and fund tax.")
        if direct_super:
            self.funds[d.super_account_id] += direct_super * factor * cash_n
        net = finance.cash_amount(record)
        if net is None and cash_n:
            self.issue("cash", f"{record.name}: confirm the bank receipt or complete its gross-to-net breakdown.")
        else:
            self.amounts["cash_received"] += (net or ZERO) * cash_n
        if pay is None and cash_n and (record.subtype == "Employment" or d.amount_basis == "Net"):
            self.issue("paid", f"{record.name}: enter tax withheld, including an explicit zero.")
        self.amounts["withheld"] += (pay or ZERO) * factor * cash_n
        self.amounts["instalments"] += (d.payg_instalment or ZERO) * factor * cash_n
        if not tax_n:
            return
        if d.tax_treatment == "Exempt":
            return
        if d.tax_treatment != "Taxable":
            self.issue("income", f"{record.name}: confirm the tax treatment.")
            return
        taxable = d.taxable_component
        if taxable is None and gross is not None:
            taxable = gross - sacrifice - (d.business_expenses or ZERO)
        if taxable is None:
            self.issue("income", f"{record.name}: add the gross amount or assessable component.")
            return
        franking = d.franking_credit or ZERO
        if franking and self.settings.eligible_franking is None:
            self.issue("income", f"{record.name}: confirm eligibility for franking credits.")
        if not self.settings.eligible_franking:
            franking = ZERO
        dividend_credit = franking * tax_n * factor
        assessable = taxable * tax_n * factor + dividend_credit
        self.amounts["franking"] += dividend_credit
        self.amounts["assessable"] += assessable
        self.rows.append(dict(name=record.name, kind=record.subtype or "Income", amount=money(assessable)))

    def contribution(self, fund):
        d = fund.details
        if not (d.personal_contribution or d.personal_contribution_deduction or d.employer_contribution):
            return
        if not d.contribution_received_date:
            self.issue("fund", f"{fund.name}: enter the fund receipt date.")
            if d.personal_contribution_deduction:
                self.issue("income", f"{fund.name}: date the personal contribution deduction.")
            return
        count = int(self.contains(d.contribution_received_date))
        if self.file.kind == "Plan" and d.payment_frequency:
            lower = max(self.start, d.start_date or self.start)
            upper = min(self.end, d.end_date or self.end)
            count = sum(1 for _ in occurrences(lower - timedelta(days=1), upper,
                        d.payment_frequency, d.contribution_received_date, d.custom_dates))
        if not count:
            return
        share = finance.personal_factor(fund)
        if share is None:
            self.issue("fund", f"{fund.name}: confirm the AUD value of contributions.")
            if d.personal_contribution_deduction:
                self.issue("income", f"{fund.name}: confirm the AUD value of the deduction.")
            return
        claim = d.personal_contribution_deduction or ZERO
        if claim and (not d.deduction_acknowledged or d.personal_contribution is None or claim > d.personal_contribution):
            self.issue("income", f"{fund.name}: verify the personal contribution and acknowledged notice of intent.")
            self.issue("fund", f"{fund.name}: confirm the concessional component of the contribution.")
            claim = ZERO
        self.amounts["personal_super_deduction"] += claim * share * count
        self.funds[fund.id] += (claim + (d.employer_contribution or ZERO)) * share * count

    def event(self, event):
        if not self.contains(event.date):
            return
        flow = self.records.get(event.flow_record_id)
        if flow and payment_count(flow, event.date, event.date):
            # The dated flow carries the income, withholding and deduction breakdown.
            if finance.cash_amount(flow) != event.amount:
                self.issue("cash", f"{flow.name}: reconcile the linked posting on {event.date} with the recorded cash amount.")
            return
        if event.tax_treatment == "Assessable income":
            self.amounts["assessable"] += event.amount
            self.rows.append(dict(name=event.note or "Cash movement", kind="Assessable receipt", amount=event.amount))
            if not event.source_id:
                self.amounts["cash_received"] += event.amount
        elif event.tax_treatment == "Deductible expense":
            self.amounts["deductions"] += event.amount
            self.rows.append(dict(name=event.note or "Cash movement", kind="Confirmed deduction", amount=-event.amount))
        elif event.tax_treatment == "Unreviewed":
            self.issue("income", f"{event.note or 'Cash movement'} on {event.date}: review the tax treatment.")

    def asset_income(self):
        # Observed Actual positions are not evidence of cash paid during a past FY.
        asset_ids = {r.id for r in self.file.records if r.kind in ("Cash", "Investments", "Property")}
        has_products = any(r.id in asset_ids and (r.rate or r.details.rent_amount or r.details.distribution_amount or r.details.coupon_rate)
                           for r in self.file.records)
        if self.file.kind != "Plan" or not self.file.as_of or not has_products:
            return
        projection_end = min(self.end, add_months(self.file.as_of, self.file.years * 12))
        if self.start <= self.file.as_of or projection_end < self.end:
            self.notices.append("Only the part of the financial year covered by the plan contributes projected product income. Reconcile the remaining period with dated receipts or annual adjustments.")
        if projection_end <= self.file.as_of or projection_end < self.start:
            return
        projection = timeline.project(self.file, through=projection_end)
        for event in projection["events"]:
            record = self.records.get(event.get("record_id"))
            day = as_date(event.get("date"))
            kind = event["kind"]
            if not record or record.id not in asset_ids or kind not in ("Interest income", "Rent", "Bond coupon", "Distribution") or not day:
                continue
            d = record.details
            attribution = (d.tax_date or day) if kind == "Distribution" else day
            if not self.contains(attribution) and not self.contains(day):
                continue
            amount = event["amount"]
            if amount is None:
                self.issue("income", f"{record.name}: product income is pending.")
                continue
            if self.contains(day) and (kind != "Distribution" or d.distribution_mode != "Reinvest"):
                self.amounts["cash_received"] += amount
            if not self.contains(attribution):
                continue
            if kind == "Distribution":
                if d.taxable_component is None:
                    self.issue("income", f"{record.name}: enter the assessable distribution component.")
                    continue
                factor = finance.personal_factor(record)
                if factor is None:
                    self.issue("income", f"{record.name}: confirm the AUD value of the distribution.")
                    continue
                amount = d.taxable_component * factor
                if d.franking_credit:
                    if self.settings.eligible_franking is None:
                        self.issue("income", f"{record.name}: confirm franking eligibility.")
                    if self.settings.eligible_franking:
                        credit = d.franking_credit * factor
                        amount += credit
                        self.amounts["franking"] += credit
            self.amounts["assessable"] += amount
            self.rows.append(dict(name=record.name, kind=kind, amount=money(amount)))

    def report(self):
        t = self.settings
        a = self.amounts
        for record in self.file.records:
            if record.kind in ("Income", "Expense"):
                self.flow(record)
            elif record.kind == "Super":
                self.contribution(record)
            elif record.kind in ("Property", "Loan") and record.details.deductible_amount is not None:
                if not record.details.tax_date:
                    self.issue("income", f"{record.name}: enter the tax attribution date for the proposed deduction.")
                elif self.contains(record.details.tax_date):
                    factor = finance.personal_factor(record)
                    if not record.details.deduction_confirmed or factor is None:
                        self.issue("income", f"{record.name}: confirm the attributed AUD deduction.")
                    else:
                        amount = record.details.deductible_amount * factor
                        a["deductions"] += amount
                        self.rows.append(dict(name=record.name, kind="Confirmed deduction", amount=-money(amount)))
            if record.details.contract_date and self.contains(record.details.contract_date) and t.net_capital_gain is None:
                self.issue("income", f"{record.name}: confirm the FY net capital gain after losses, discounts and exemptions.")
        for event in self.file.events:
            self.event(event)
        if t.reviewed:
            self.asset_income()
        else:
            self.issue("income", "Reconcile the full financial year's income, deductions, contributions and adjustments.")
        a["cash_received"] += t.additional_cash or ZERO
        assessable = a["assessable"] + (t.additional_income or ZERO) + (t.net_capital_gain or ZERO)
        deductions = a["deductions"] + (t.additional_deductions or ZERO)
        personal_claim = a["personal_super_deduction"]
        if personal_claim > max(ZERO, assessable - deductions):
            self.issue("income", "Review the personal super deduction against the available taxable income.")
        deductions += personal_claim
        taxable = max(ZERO, assessable - deductions) if not self.issues["income"] else None
        scale = SCALES.get(self.start.year)
        if scale is None:
            self.issue("rules", "Resident rate tables cover 2024–25, 2025–26 and 2026–27.")
        if t.residency != "Full-year resident":
            self.issue("rules", "The estimate requires an adult full-year Australian resident using the tax-free threshold.")
        base = resident_tax(taxable, scale[0]) if scale and taxable is not None and t.residency == "Full-year resident" else None
        lito = min(base, low_income_offset(taxable)) if base is not None else None
        levy = None
        if t.medicare == "Exempt":
            levy = ZERO
        elif t.medicare == "Full 2%" and taxable is not None:
            levy = taxable * D(".02")
        elif t.medicare == "Reviewed amount":
            levy = t.medicare_amount
        if t.medicare == "Pending" or (t.medicare == "Reviewed amount" and levy is None):
            self.issue("rules", "Confirm the Medicare levy, including any family reduction or exemption.")
        fund_tax = ZERO
        for fund_id, amount in self.funds.items():
            if not amount:
                continue
            fund = self.records.get(fund_id)
            if not fund or fund.kind != "Super" or fund.details.fund_tax_rate is None:
                self.issue("fund", "Link each concessional contribution to a super account with its confirmed contributions tax rate.")
            else:
                fund_tax += amount * fund.details.fund_tax_rate / HUNDRED
        contrib = sum(self.funds.values(), ZERO)
        if scale and contrib > scale[1]:
            self.issue("rules", "Contributions exceed the general cap. Review carry-forward space and any excess assessment.")
        if contrib and taxable is not None and taxable + contrib > 250000:
            self.notices.append("Review Division 293 income and the separate additional contributions tax assessment.")
        estimate = None
        if base is not None and levy is not None and not self.issues["rules"]:
            estimate = (max(ZERO, base - lito - (t.nonrefundable_offsets or ZERO)) + levy +
                        (t.other_levies or ZERO) - a["franking"] - (t.refundable_offsets or ZERO))
        assessed = t.assessed_liability if (self.file.kind == "Actual" and t.assessment_fy == self.start.year and t.assessment_date) else None
        liability = assessed if assessed is not None else estimate
        paid = (a["withheld"] + a["instalments"] + (t.payg_instalments or ZERO)) if t.reviewed and not self.issues["paid"] else None
        balance = liability - paid if liability is not None and paid is not None else None
        annual_cash = None
        if liability is not None and paid is not None and not self.issues["cash"]:
            annual_cash = a["cash_received"] + a["withheld"] - liability
        result = dict(taxable_income=taxable, assessable_income=assessable, deductions=deductions, base_tax=base,
                      lito=lito, medicare=levy, franking=a["franking"], estimate=estimate, assessed=assessed,
                      personal_tax=liability, tax_paid=paid, withheld=a["withheld"] if not self.issues["paid"] and t.reviewed else None,
                      instalments=a["instalments"] + (t.payg_instalments or ZERO) if t.reviewed else None,
                      balance_due=balance, after_tax_cash=annual_cash, cash_received=a["cash_received"] if not self.issues["cash"] and t.reviewed else None,
                      super_tax=fund_tax if t.reviewed and not self.issues["fund"] and not self.issues["contributions"] else None,
                      concessional=contrib if not self.issues["contributions"] else None,
                      concessional_cap=scale[1] if scale else None)
        return {**{key: money(value) for key, value in result.items()},
                "financial_year": f"{self.start.year}–{str(self.end.year)[2:]}", "fy_start": self.start.year,
                "start": self.start, "end": self.end, "source": "Notice of assessment" if assessed is not None else "Estimate",
                "issues": list(dict.fromkeys(item for group in self.issues.values() for item in group)), "notes": self.notices, "rows": self.rows}

"""Dated client-share AUD positions with double-sided transfers and product settlements."""
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal as D
from functools import lru_cache

from .finance import (ZERO, attributed, cash_amount, cents, linked_loan, number,
                      scheduled_payment, totals)
from .schedule import PER_YEAR, add_months, as_date, occurrences


BALANCE_TYPES = {"Property": "property", "Cash": "cash", "Investments": "investments",
                 "Super": "super", "Loan": "debt", "Other asset": "other"}


def category(record):
    if record.kind == "Cash" and record.subtype == "Term deposit":
        return "deposits"
    return BALANCE_TYPES.get(record.kind)


def summarise(positions, categories):
    result = dict.fromkeys((*BALANCE_TYPES.values(), "deposits"), ZERO)
    for key, value in positions.items():
        group = categories[key]
        if value is None:
            result[group] = None
        elif result[group] is not None:
            result[group] += value
    return result


@lru_cache(maxsize=4096)
def growth_factor(rate, months):
    if not rate:
        return D(1)
    if rate == -100:
        return ZERO
    return (1 + rate / 100) ** (months / 12)


def point(day, balances):
    asset_values = [v for k, v in balances.items() if k != "debt"]
    assets = sum(asset_values, ZERO) if None not in asset_values else None
    worth = assets - balances["debt"] if assets is not None and balances["debt"] is not None else None
    return {"date": day, **{k: cents(v) for k, v in balances.items()}, "assets": cents(assets), "worth": cents(worth)}


class Projection:
    def __init__(self, file, records, end, *, require_super_return=False):
        self.file = file
        self.start = file.as_of
        self.day = self.start
        self.end = end
        self.require_super_return = require_super_return
        self.records = {r.id: r for r in records}
        self.groups = {r.id: group for r in records if (group := category(r))}
        self.summary = totals(records, self.start, file.confirmed_empty_groups)
        self.pos = {r.id: attributed(r, r.amount) if r.kind == "Loan" else self.summary["record_amounts"][r.id]
                    for r in records if r.id in self.groups}
        self.notes = {}
        self.events = []
        self.points = []
        self.closed = set()
        self.queue = defaultdict(list)
        banks = [r for r in records if self.groups.get(r.id) == "cash"]
        self.default_bank = next((r.id for r in banks if r.subtype == "Transaction account"),
                                 next((r.id for r in banks if "offset" not in r.subtype.lower()), None))
        self.fallback_cash = self.unused_id("unassigned-cash")
        self.unassigned_super = self.unused_id("unassigned-super")
        self.strategy = self.unused_id("strategy-investments")
        self.target_loan = linked_loan(file, records)
        self.interest = {r.id: ZERO for r in records if r.kind == "Loan" and r.rate is not None}
        self.accrued = {r.id: attributed(r, number(r, "accrued_interest", ZERO)) or ZERO for r in records}
        self.fees_due = {r.id: attributed(r, number(r, "unpaid_fees", ZERO)) or ZERO for r in records}
        self.loan_payments = {}
        self.loan_freq = {}
        self.loan_next_rate = {}
        self.linked_payment = {}
        self.term_rates = {}
        self.last_coupon = {}
        self.growing = {}
        self.offsets = defaultdict(list)
        self.scheduled_loans = set()
        self.daily_loans = set()
        self.interest_accounts = set()
        self.extra = self.invested = ZERO
        self.partial_month = D(1)
        self.flows = defaultdict(lambda: ZERO)
        self.counter = defaultdict(int)
        self.incomplete_returns = set()
        self.pending_cash = set()
        self.manual_interest = set()
        self.posted_loan_interest = {}
        self.linked_movements = {(e.flow_record_id, e.date) for e in file.events if e.flow_record_id}
        self.used_transfer_room = ZERO

    def unused_id(self, name):
        while name in self.records:
            name = "_" + name
        return name

    def note(self, message):
        self.notes[message] = None

    def bank(self, record=None):
        chosen = record.details.get("payment_account_id") if record else None
        if chosen and self.groups.get(chosen) == "cash":
            return chosen
        if chosen:
            self.note(f"{record.name}: settlement account is unavailable. Cash is shown as unassigned.")
        elif self.default_bank:
            return self.default_bank
        self.pos.setdefault(self.fallback_cash, ZERO)
        self.groups[self.fallback_cash] = "cash"
        return self.fallback_cash

    def adjust(self, key, amount):
        if key is not None:
            if amount is None or self.pos[key] is None:
                self.pos[key] = None
            else:
                self.pos[key] += amount

    def audit(self, record, kind, amount, source=None, target=None, **fields):
        if amount == 0:
            return
        token = (self.day, record.id, kind)
        self.counter[token] += 1
        self.events.append(dict(id=f"{self.day}:{record.id}:{kind}:{self.counter[token]}",
                                date=self.day, record_id=record.id, kind=kind, amount=cents(amount),
                                source_cash=self.groups.get(source) == "cash", target_cash=self.groups.get(target) == "cash",
                                source_id=source, target_id=target, fee=ZERO, **fields))

    def move(self, record, kind, amount, source=None, target=None):
        amount = cents(amount)
        if amount == 0:
            return
        self.adjust(source, -amount if amount is not None else None)
        self.adjust(target, amount)
        self.audit(record, kind, amount, source, target)

    def on(self, day, priority, handler, *args):
        if day and self.start < day <= self.end:
            self.queue[day].append((priority, handler, args))

    def repeat(self, record, frequency, priority, handler, *args, anchor=None):
        d = record.details
        anchor = anchor or d.get("first_payment_date") or d.get("start_date") or self.start
        end = min(self.end, as_date(d.get("end_date")) or self.end)
        for day in occurrences(self.start, end, frequency, as_date(anchor), d.get("custom_dates")):
            if not d.get("start_date") or day >= as_date(d.get("start_date")):
                if handler == self.budget:
                    if (record.id, day) in self.linked_movements:
                        if record.kind == "Income" and record.subtype == "Employment":
                            self.on(day, priority, self.payroll_super, record)
                        continue
                    if record.kind == "Income" and record.subtype == "Interest":
                        self.manual_interest.add((d.linked_asset_id or record.related, day))
                self.on(day, priority, handler, record, *args)

    def prepare(self):
        for r in self.records.values():
            if r.kind == "Expense" and r.subtype == "Loan repayments":
                loan_id = r.related or r.details.get("linked_asset_id")
                if self.groups.get(loan_id) == "debt":
                    self.linked_payment.setdefault(loan_id, []).append(r)
            if r.kind == "Cash" and "offset" in r.subtype.lower():
                loan_id = r.related or r.details.get("linked_asset_id")
                if self.groups.get(loan_id) == "debt":
                    self.offsets[loan_id].append(r)
                    self.on(r.details.get("offset_start_date"), 0, self.noop)
                else:
                    self.note(f"{r.name}: choose the linked loan to calculate offset interest.")
        for r in self.records.values():
            self.prepare_record(r)
        for event in self.file.events:
            flow = self.records.get(event.flow_record_id)
            if flow and flow.subtype == "Interest":
                self.manual_interest.add((flow.details.linked_asset_id or flow.related, event.date))
            self.on(event.date, 60 if flow and flow.subtype == "Loan interest" else 25, self.movement, event)
        month = 1
        while True:
            day = add_months(self.start, month)
            if day > self.end:
                break
            self.on(day, 70, self.strategy_payment)
            self.on(day, 99, self.snapshot)
            if day == date.max:
                break
            month += 1
        if self.end > self.start and self.end != add_months(self.start, month - 1):
            self.on(self.end, 99, self.snapshot)
        if self.file.invest:
            self.groups[self.strategy] = "investments"
            self.pos[self.strategy] = ZERO
            if self.file.return_rate is not None:
                self.growing[self.strategy] = self.file.return_rate
            else:
                self.note("Enter a return assumption for the future value of new investment contributions.")
        if not self.summary["cash_flow_ready"]:
            self.note("The cash budget is incomplete. Confirm income and expenses, including any categories with no payments.")

    @staticmethod
    def noop():
        pass

    def prepare_record(self, r):
        d = r.details
        group = self.groups.get(r.id)
        if r.is_investment_account:
            if self.pos[r.id]:
                self.note(f"{r.name}: the unclassified balance is held at its opening value in the forecast.")
            return
        if group in ("property", "super", "investments", "other"):
            rate = number(r, "growth_rate", self.file.return_rate if group == "investments" else None)
            if rate is not None:
                if group == "super" and d.return_tax_basis == "Gross" and rate > 0:
                    if d.fund_earnings_tax_rate is None:
                        self.incomplete_returns.add(r.id)
                        self.note(f"{r.name}: enter the fund earnings tax rate for a gross return.")
                    else:
                        rate *= 1 - d.fund_earnings_tax_rate / 100
                self.growing[r.id] = rate
            elif ((group == "super" and self.require_super_return) or d.get("return_basis") or d.get("return_tax_basis") or
                  (d.currency and group == "investments" and r.subtype != "Bonds")):
                self.incomplete_returns.add(r.id)
                self.note(f"{r.name}: enter the return assumption, including an explicit zero for no growth.")
            elif r.amount and not (r.subtype == "Bonds" and r.maturity):
                self.note(f"{r.name}: carried at its opening value until a return or revaluation is entered.")
        if r.kind in ("Income", "Expense"):
            repayments = any(r in scheduled for scheduled in self.linked_payment.values())
            if not repayments:
                self.repeat(r, r.frequency, 60 if r.subtype == "Loan interest" else 20, self.budget)
            return
        if group == "debt":
            self.prepare_loan(r)
            if d.annual_fee:
                self.repeat(r, "Annually", 28, self.loan_annual_fee)
        if group in ("cash", "deposits"):
            self.prepare_deposit(r)
        if group == "property":
            if d.get("rent_amount") is not None or d.get("operating_cost_amount") is not None:
                self.repeat(r, d.get("rent_frequency", "Monthly"), 22, self.rent)
        if group in ("property", "other", "investments") and d.get("sale_date"):
            self.on(d.get("contract_date", d.sale_date), 12, self.capital_gain, r)
            self.on(d.sale_date, 31, self.sale, r)
        if group == "investments":
            if d.get("distribution_date"):
                self.on(d.distribution_date, 27, self.distribution, r)
            if r.subtype.lower() in ("bond", "bonds", "fixed interest") or d.get("face_value") is not None:
                if d.get("coupon_rate") is not None:
                    self.repeat(r, d.get("payment_frequency", "Annually"), 26, self.coupon)
                if r.maturity:
                    self.on(r.maturity, 32, self.redeem, r)
        if group == "super":
            if d.pension_transfer_amount:
                if d.pension_start_date:
                    self.on(d.pension_start_date, 23, self.start_pension, r)
                else:
                    self.note(f"{r.name}: choose a transfer date for the retirement phase.")
            if any(d.get(k) is not None for k in ("employer_contribution", "personal_contribution")):
                self.repeat(r, d.get("payment_frequency", "Once" if d.contribution_received_date else "Monthly"), 24, self.fund_deposit,
                            anchor=d.get("contribution_received_date"))
            if d.get("drawdown_amount") is not None:
                self.repeat(r, d.get("drawdown_frequency", "Monthly"), 29, self.drawdown)
            if d.get("annual_fee") or d.get("annual_insurance"):
                self.repeat(r, "Monthly", 28, self.fund_fees, anchor=self.start)
        elif group in ("cash", "deposits") and d.get("annual_fee"):
            self.repeat(r, "Annually", 28, self.account_fee)

    def prepare_deposit(self, r):
        d = r.details
        term = self.groups[r.id] == "deposits"
        if d.rate_conditions:
            self.note(f"{r.name}: the forecast uses the entered rate. Verify any tier or bonus conditions against the product terms.")
        if r.rate is not None or term:
            self.interest_accounts.add(r.id)
            self.term_rates[r.id] = r.rate
        freq = d.get("interest_frequency", "At maturity" if term else "Monthly")
        if r.rate is not None and freq != "At maturity":
            self.repeat(r, freq, 15, self.bank_interest)
        if not term:
            return
        day = r.maturity
        while day and self.start < day <= self.end:
            self.on(day, 30, self.mature, r)
            months = d.get("renewal_months")
            if d.get("maturity_action") not in ("Renew principal", "Renew principal and interest") or not months or day == date.max:
                break
            day = add_months(day, months)
        if not r.maturity:
            self.note(f"{r.name}: maturity date pending.")

    def prepare_loan(self, r):
        d = r.details
        if d.interest_free_terms:
            self.note(f"{r.name}: the forecast uses the entered rate. Review any interest-free or promotional period.")
        linked = self.linked_payment.get(r.id, [])
        freq = d.get("payment_frequency", linked[0].frequency if linked else r.frequency)
        self.loan_freq[r.id] = freq
        self.loan_next_rate[r.id] = r.rate
        self.scheduled_loans.add(r.id)
        if d.get("interest_basis") == "Daily" or self.offsets[r.id]:
            self.daily_loans.add(r.id)
        self.on(d.get("rate_change_date"), 5, self.reprice, r)
        self.on(d.get("interest_only_end"), 5, self.reset_io, r)
        if r.rate is None:
            self.note(f"{r.name}: contractual interest and the principal split need a confirmed rate.")
        if linked:
            for item in linked:
                self.repeat(item, item.frequency, 40, self.linked_loan_payment, r)
        else:
            self.repeat(r, freq, 40, self.loan_payment)
        self.set_payment(r)

    def set_payment(self, r):
        data = r.details
        fixed = attributed(r, number(r, "payment_amount"))
        periods = PER_YEAR.get(self.loan_freq[r.id])
        rate = self.loan_next_rate[r.id]
        if fixed is not None or not periods or self.pos[r.id] is None or rate is None or not r.years:
            self.loan_payments[r.id] = fixed
        else:
            elapsed = (self.day - self.start).days
            count = max(1, round(r.years * periods - elapsed * periods / 365.25))
            self.loan_payments[r.id] = cents(scheduled_payment(self.pos[r.id], self.period_rate(r, rate, periods), count))

    @staticmethod
    def period_rate(r, rate, periods):
        if r.details.get("rate_basis") == "Effective":
            return (1 + rate / 100) ** (D(1) / periods) - 1
        return rate / (periods * 100)

    def reprice(self, r):
        self.loan_next_rate[r.id] = number(r, "revised_rate")
        self.set_payment(r)
        if self.loan_next_rate[r.id] is None:
            self.interest.pop(r.id, None)
            self.note(f"{r.name}: enter the rate effective from the repricing date.")

    def reset_io(self, r):
        self.loan_next_rate[r.id] = number(r, "post_io_rate", self.loan_next_rate[r.id])
        self.set_payment(r)

    def offset_balance(self, loan_id, at):
        result = ZERO
        for r in self.offsets[loan_id]:
            if r.details.get("offset_start_date") and at < r.details.offset_start_date:
                continue
            balance, pct = self.pos[r.id], number(r, "offset_pct")
            if balance is None or pct is None:
                self.note(f"{r.name}: enter both the offset balance and eligible percentage.")
                return None
            result += max(ZERO, balance) * pct / 100
        return result

    def accrue(self, before, day, months):
        days = (day - before).days
        for key, rate in self.growing.items():
            if key not in self.closed and self.pos[key] is not None and self.pos[key]:
                self.pos[key] *= growth_factor(rate, months)
                r = self.records.get(key)
                if r and r.kind == "Other asset" and r.details.get("residual_value") is not None:
                    self.pos[key] = max(self.pos[key], attributed(r, r.details.residual_value))
        for key in self.daily_loans | self.interest_accounts:
            if key in self.closed or self.pos[key] is None:
                continue
            r = self.records[key]
            rate = self.loan_next_rate.get(key, self.term_rates.get(key))
            if rate is None or rate == 0:
                continue
            balance = max(ZERO, self.pos[key])
            if key in self.daily_loans:
                offset = self.offset_balance(key, before)
                if offset is None:
                    self.interest.pop(key, None)
                    continue
                balance = max(ZERO, balance - offset)
            denom = r.details.get("day_count", 365)
            if r.details.get("interest_basis") == "Periodic" and key in self.interest_accounts:
                factor = (growth_factor(rate, months) - 1 if r.details.get("rate_basis") == "Effective"
                          else rate * months / 1200)
            elif r.details.get("rate_basis") == "Effective":
                factor = (1 + rate / 100) ** (D(days) / denom) - 1
            else:
                factor = rate * days / (denom * 100)
            self.accrued[key] += balance * factor

    def bank_interest(self, r):
        if r.id in self.closed:
            return
        bank = self.bank(r) if self.groups[r.id] == "deposits" or r.details.get("payment_account_id") else r.id
        if (r.id, self.day) not in self.manual_interest:
            self.move(r, "Interest income", self.accrued[r.id], target=bank)
        self.accrued[r.id] = ZERO

    def account_fee(self, r):
        if r.id not in self.closed:
            self.move(r, "Account fee", attributed(r, r.details.annual_fee), source=r.id)

    def mature(self, r):
        if r.id in self.closed:
            return
        d = r.details
        action = d.get("maturity_action")
        if not action:
            self.note(f"{r.name}: choose where the deposit settles at maturity.")
            self.closed.add(r.id)
            self.pos[r.id] = None
            self.pending_cash.add(self.bank(r))
            return
        destination = r.id if action == "Renew principal and interest" else self.bank(r)
        known = self.term_rates[r.id] is not None
        if (r.id, self.day) not in self.manual_interest:
            self.move(r, "Interest income", self.accrued[r.id] if known else None, target=destination)
        if not known:
            self.note(f"{r.name}: enter the contractual deposit interest rate.")
        self.accrued[r.id] = ZERO
        if action == "Pay to bank":
            self.move(r, "Deposit maturity", self.pos[r.id], r.id, destination)
            self.pos[r.id] = ZERO
            self.closed.add(r.id)
        else:
            self.term_rates[r.id] = number(r, "renewal_rate")
            if self.term_rates[r.id] is None or not d.get("renewal_months"):
                self.note(f"{r.name}: enter the next term and renewal rate to continue the deposit forecast.")
                if self.day < self.end:
                    self.incomplete_returns.add(r.id)

    def linked_loan_payment(self, expense, r):
        self.loan_payment(r, cash_amount(expense), expense)

    def loan_annual_fee(self, r):
        if r.id not in self.closed and self.pos[r.id] != 0:
            self.move(r, "Loan annual fee", attributed(r, r.details.annual_fee), source=self.bank(r))

    def loan_payment(self, r, override=None, expense=None):
        principal = self.pos[r.id]
        if principal == 0 and not self.accrued[r.id] and not self.fees_due[r.id]:
            return
        bank = self.bank(expense if expense and expense.details.get("payment_account_id") else r)
        rate = self.loan_next_rate[r.id]
        payment = override if expense else self.loan_payments[r.id]
        if principal is None or rate is None or (expense and override is None):
            if expense or payment is not None:
                self.move(r, "Loan repayment (split pending)", payment, source=bank)
                self.posted_loan_interest[r.id, self.day] = None
            return
        freq = expense.frequency if expense else self.loan_freq[r.id]
        periods = PER_YEAR.get(freq)
        if r.id not in self.daily_loans and periods:
            self.accrued[r.id] += principal * self.period_rate(r, rate, periods)
        due = cents(self.accrued[r.id])
        fees = cents(self.fees_due[r.id] + (attributed(r, number(r, "fee_per_payment", ZERO)) or ZERO))
        io = "interest only" in r.subtype.lower().replace("-", " ") and (
            not r.details.get("interest_only_end") or self.day < r.details.interest_only_end)
        if io and not expense and r.details.get("payment_amount") is None:
            payment = due + fees
        if payment is None:
            if due or principal:
                self.note(f"{r.name}: enter the contracted payment or remaining term.")
            self.interest.pop(r.id, None)
            return
        # A cent-rounded schedule retires the small final residual on the last due date.
        if r.years and self.day >= add_months(self.start, r.years * 12) and not io and not expense and r.details.get("payment_amount") is None:
            payment = principal + due + fees
        payment = min(cents(payment), principal + due + fees)
        paid_interest = min(payment, due)
        paid_fees = min(payment - paid_interest, fees)
        paid_principal = min(principal, max(ZERO, payment - paid_interest - paid_fees))
        if r.id in self.interest:
            # Include accrued interest once, excluding carried arrears counted on the prior due date.
            self.interest[r.id] += max(ZERO, due - self.last_coupon.get(r.id, ZERO))
        self.accrued[r.id] = due - paid_interest
        self.last_coupon[r.id] = self.accrued[r.id]
        self.fees_due[r.id] = fees - paid_fees
        self.move(r, "Loan interest", paid_interest, source=bank)
        self.posted_loan_interest[r.id, self.day] = paid_interest
        self.move(r, "Loan fees", paid_fees, source=bank)
        self.pay_principal(r, paid_principal, bank, "Loan principal")

    def pay_principal(self, r, amount, bank, kind):
        self.adjust(bank, -amount if amount is not None else None)
        self.adjust(r.id, -amount if amount is not None else None)
        self.audit(r, kind, amount, bank, r.id)
        self.flows["repayment"] += amount or ZERO

    def interest_in_repayment(self, flow, value):
        if not flow or flow.subtype != "Loan interest":
            return False
        key = (flow.details.linked_asset_id or flow.related, self.day)
        if key not in self.posted_loan_interest:
            return False
        if self.posted_loan_interest[key] != value:
            self.note(f"{flow.name}: review the interest split for {self.day}. The forecast uses the linked loan repayment.")
        return True

    def budget(self, r):
        if r.related in self.closed or r.details.get("linked_asset_id") in self.closed:
            return
        bank = self.bank(r)
        value = cash_amount(r)
        if value is not None and r.details.growth_rate:
            elapsed = D((self.day - self.start).days) / D("365.25")
            value = cents(value * growth_factor(r.details.growth_rate, 12 * elapsed))
        if self.interest_in_repayment(r, value):
            return
        if r.subtype == "Interest" and not r.details.payment_account_id:
            product = self.records.get(r.details.linked_asset_id or r.related)
            if product and product.kind == "Cash" and not product.details.payment_account_id and (
                    product.subtype != "Term deposit" or product.details.maturity_action == "Renew principal and interest"):
                bank = product.id
            elif product:
                bank = self.bank(product)
        if r.kind == "Income":
            if r.subtype == "Super pension":
                fund = self.records.get(r.details.super_account_id)
                if not fund or fund.kind != "Super":
                    self.note(f"{r.name}: link the paying super account to reconcile the withdrawal.")
                    self.pending_cash.add(bank)
                    return
                withheld = attributed(r, number(r, "tax_withheld", ZERO))
                gross = None if value is None or withheld is None else value + withheld
                balance = self.pos[fund.id]
                paid = min(max(ZERO, balance), gross) if balance is not None and gross is not None else None
                tax = min(withheld, paid) if paid is not None else None
                self.move(r, "Super withdrawal", paid - tax if paid is not None else None, fund.id, bank)
                self.move(r, "Pension withholding", tax, source=fund.id)
                return
            self.move(r, "Income", value, target=bank)
            self.flows["income"] += value or ZERO
            self.payroll_super(r)
        else:
            card = self.records.get(r.details.get("credit_card_id"))
            if card and r.subtype == "Credit card repayment":
                principal = self.pos[card.id]
                cleared = min(max(ZERO, principal), value) if principal is not None and value is not None else None
                self.pay_principal(card, cleared, bank, "Card repayment")
                return
            if card and card.kind == "Loan":
                self.adjust(card.id, value)
                self.audit(r, "Card purchase", value, target=card.id)
            elif r.details.get("credit_card_id"):
                self.note(f"{r.name}: link a valid credit card to post this purchase.")
            else:
                self.move(r, "Expense", value, source=bank)
            self.flows["expense"] += value or ZERO

    def rent(self, r):
        if r.id in self.closed or self.day == r.details.get("sale_date"):
            return
        periods = r.details.get("property_periods", [])
        rented = not periods or any((not p.start or p.start <= self.day) and
                                    (not p.end or self.day <= p.end) and p.use == "Rented" for p in periods)
        bank = self.bank(r)
        if rented and r.details.get("rent_amount") is not None:
            self.move(r, "Rent", attributed(r, r.details.rent_amount), target=bank)
        if r.details.get("operating_cost_amount") is not None:
            self.move(r, "Property expense", attributed(r, r.details.operating_cost_amount), source=bank)

    def capital_gain(self, r):
        sale, cost = (number(r, key) for key in ("sale_price", "cost_base"))
        if cost is None and r.kind == "Investments" and r.details.cost_lots and all(p.cost is not None for p in r.details.cost_lots):
            cost = sum(p.cost + (p.fees or ZERO) for p in r.details.cost_lots)
        if sale is None or cost is None:
            self.note(f"{r.name}: sale proceeds or cost base are missing for the capital gain review.")
            self.audit(r, "Capital gain", None)
            return
        net = sale - number(r, "selling_costs", ZERO)
        basis = cost + number(r, "capital_improvements", ZERO) - number(r, "capital_works_adjustments", ZERO)
        self.audit(r, "Capital gain", attributed(r, net - basis))

    def sale(self, r):
        if r.id in self.closed:
            return
        bank = self.bank(r)
        self.move(r, "Sale proceeds", attributed(r, number(r, "sale_price")), target=bank)
        self.move(r, "Selling costs", attributed(r, number(r, "selling_costs", ZERO)), source=bank)
        self.audit(r, "Dispose of holding", self.pos[r.id], source=r.id)
        self.pos[r.id] = ZERO
        self.closed.add(r.id)
        for loan in self.records.values():
            if loan.kind == "Loan" and (loan.details.get("linked_asset_id") or loan.related) == r.id:
                self.pay_principal(loan, self.pos[loan.id], bank, "Loan settlement")
                self.move(loan, "Loan interest", self.accrued[loan.id], source=bank)
                self.move(loan, "Loan fees", self.fees_due[loan.id], source=bank)
                self.pos[loan.id] = self.accrued[loan.id] = self.fees_due[loan.id] = ZERO
                self.closed.add(loan.id)

    def distribution(self, r):
        if r.id in self.closed or r.details.get("return_basis") == "Total return":
            return
        mode = r.details.get("distribution_mode")
        if mode is None:
            self.note(f"{r.name}: choose cash or reinvestment for the distribution.")
            self.incomplete_returns.add(r.id)
            self.pending_cash.add(self.bank(r))
            return
        destination = r.id if mode == "Reinvest" else self.bank(r)
        self.move(r, "Distribution", attributed(r, number(r, "distribution_amount")), target=destination)

    @staticmethod
    def bond_face(r):
        face = number(r, "face_value")
        if face is None:
            return None
        return attributed(r, face * (r.units if r.units is not None else 1))

    def coupon(self, r):
        if r.id in self.closed or (r.id, self.day) in self.manual_interest:
            return
        periods = PER_YEAR.get(r.details.get("payment_frequency", "Annually"), 1)
        face = self.bond_face(r)
        amount = face * r.details.coupon_rate / (100 * periods) if face is not None else None
        self.move(r, "Bond coupon", amount, target=self.bank(r))

    def redeem(self, r):
        if r.id in self.closed:
            return
        face = self.bond_face(r)
        self.audit(r, "Dispose of holding", self.pos[r.id], source=r.id)
        if face is None:
            self.note(f"{r.name}: face value is needed at redemption.")
        self.move(r, "Bond redemption", face, target=self.bank(r))
        self.pos[r.id] = ZERO
        self.closed.add(r.id)

    def payroll_super(self, r):
        d = r.details
        amount = (d.employer_super or ZERO) + (d.salary_sacrifice or ZERO)
        if d.employer_super_applies and d.employer_super is None:
            amount = None
            self.note(f"{r.name}: enter the employer super amount per pay.")
        elif r.subtype == "Employment" and d.employer_super_applies is None:
            self.note(f"{r.name}: employer super is unconfirmed. Only recorded contributions are projected.")
        if amount == ZERO:
            return
        fund = self.records.get(d.super_account_id)
        if fund and fund.kind == "Super":
            self.credit_fund(fund, attributed(r, amount), r)
        else:
            self.note(f"{r.name}: link a super account for payroll contributions.")
            self.groups[self.unassigned_super] = "super"
            self.pos[self.unassigned_super] = None

    def credit_fund(self, fund, amount, source_record, source_bank=None, taxable=None):
        self.move(source_record, "Super contribution", amount, source=source_bank, target=fund.id)
        if taxable is None:
            taxable = amount
        if taxable == 0:
            return
        tax_rate = number(fund, "fund_tax_rate")
        if tax_rate is None:
            self.note(f"{fund.name}: confirm the contributions tax rate to project the net fund balance.")
        tax = taxable * tax_rate / 100 if taxable is not None and tax_rate is not None else None
        self.move(fund, "Fund contributions tax", tax, source=fund.id)

    def fund_deposit(self, r):
        data = r.details
        if data.get("employer_contribution") is not None:
            self.credit_fund(r, attributed(r, data.employer_contribution), r)
        if data.get("personal_contribution") is not None:
            deduction = min(number(r, "personal_contribution_deduction", ZERO), data.personal_contribution)
            taxable = deduction if data.get("deduction_acknowledged") else ZERO
            self.credit_fund(r, attributed(r, data.personal_contribution), r, self.bank(r), attributed(r, taxable))

    def fund_fees(self, r):
        for field, kind in (("annual_fee", "Fund fee"), ("annual_insurance", "Fund insurance")):
            if field == "annual_fee" and r.details.fees_in_return:
                continue
            fee = attributed(r, number(r, field, ZERO))
            self.move(r, kind, fee / 12 if fee is not None else None, source=r.id)

    def start_pension(self, r):
        d = r.details
        target = self.records.get(d.retirement_account_id)
        amount = attributed(r, d.pension_transfer_amount)
        room = attributed(r, d.available_transfer_room)
        if not target or target.id == r.id or target.subtype != "Account-based pension":
            self.note(f"{r.name}: choose a separate receiving pension account for the phase transfer.")
            return
        if (d.pension_access_date is None or self.day < d.pension_access_date or not d.release_evidence
                or amount is None or room is None or self.pos[r.id] is None
                or amount > min(self.pos[r.id], room - self.used_transfer_room)):
            self.note(f"{r.name}: phase transfer is pending review of release, balance or remaining personal cap space.")
            self.pending_cash.update((r.id, target.id))
            return
        self.move(r, "Retirement phase transfer", amount, r.id, target.id)
        self.used_transfer_room += amount

    def drawdown(self, r):
        if r.details.get("pension_access_date") and self.day < r.details.pension_access_date:
            return
        requested = attributed(r, number(r, "drawdown_amount"))
        balance = self.pos[r.id]
        paid = min(max(ZERO, balance), requested) if requested is not None and balance is not None else None
        withheld = attributed(r, number(r, "tax_withheld", ZERO))
        tax = min(withheld, paid) if withheld is not None and paid is not None else None
        self.move(r, "Super withdrawal", paid-tax if paid is not None and tax is not None else None, r.id, self.bank(r))
        self.move(r, "Pension withholding", tax, source=r.id)
        if requested is not None and paid is not None and paid < requested:
            self.note(f"{r.name}: funds no longer cover the scheduled drawdown from {self.day}.")
            # Keep the earliest shortfall as the persistent exhaustion warning.
            self.closed.add(f"drawdown:{r.id}")

    def movement(self, event):
        from .movements import postings

        if self.interest_in_repayment(self.records.get(event.flow_record_id), event.amount):
            return
        try:
            changes = postings(event, self.records.values())
            if event.kind in ("Investment sale", "Super rollover"):
                balance = self.pos[event.source_id]
                if balance is None or balance < -changes[event.source_id]:
                    self.note(f"{event.date}: review the available balance before posting {event.kind.lower()}.")
                    self.pending_cash.update((event.source_id, event.target_id))
                    return
            if event.kind in ("Loan repayment", "Card repayment", "Super withdrawal"):
                key = event.source_id if event.kind == "Super withdrawal" else event.target_id
                balance = self.pos[key]
                if balance is None:
                    self.note(f"{event.date}: confirm the balance before posting {event.kind.lower()}.")
                    self.pending_cash.add(event.target_id if event.kind == "Super withdrawal" else event.source_id)
                    return
                if -changes[key] > balance:
                    adjusted = cents(event.amount * max(ZERO, balance) / -changes[key])
                    if not adjusted:
                        return
                    event = event.model_copy(update={"amount": adjusted})
                    changes = postings(event, self.records.values())
                    changes[key] = -balance
                    self.note(f"{event.date}: {event.kind} capped at the available balance.")
        except ValueError as exc:
            self.note(f"{event.date}: {exc}")
            return
        for key, value in changes.items():
            self.adjust(key, value)
        self.events.append({**event.model_dump(), "record_id": event.flow_record_id or event.target_id or event.source_id,
                            "source_cash": self.groups.get(event.source_id) == "cash",
                            "target_cash": self.groups.get(event.target_id) == "cash"})
        if event.kind in ("Card repayment", "Loan repayment"):
            self.flows["repayment"] += event.amount
        if event.kind in ("Income", "Expense", "Card purchase"):
            self.flows["income" if event.kind == "Income" else "expense"] += event.amount

    def strategy_payment(self):
        if self.file.mortgage:
            loan = self.target_loan
            if loan is None:
                self.note("Choose a loan for the extra repayment strategy.")
            else:
                balance = self.pos[loan.id]
                extra = min(max(ZERO, balance), self.file.mortgage) if balance is not None else None
                if extra is None:
                    self.extra = None
                    self.note(f"{loan.name}: confirm principal before allocating additional repayments.")
                elif self.extra is not None:
                    self.extra += extra
                self.pay_principal(loan, extra, self.bank(loan), "Extra principal")
        if self.file.invest:
            bank = self.bank()
            self.invested += self.file.invest
            self.adjust(bank, -self.file.invest)
            self.adjust(self.strategy, self.file.invest)
            self.audit(self.file, "Investment contribution", self.file.invest, bank, self.strategy)

    def balances(self):
        positions = dict(self.pos)
        for key, group in self.groups.items():
            if group == "debt" and positions[key] is not None:
                positions[key] += self.accrued[key] + self.fees_due[key]
        if self.day > self.start:
            for key in (self.incomplete_returns | self.pending_cash) - self.closed:
                positions[key] = None
        return positions

    def snapshot(self):
        positions = self.balances()
        balances = summarise(positions, self.groups)
        if self.day > self.start and not self.summary["cash_flow_ready"]:
            balances["cash"] = None
        self.points.append({**point(self.day, balances), "extra": cents(self.extra),
                            "contributed": cents(self.invested), "contribution_value": self.contribution_value(),
                            "interest": cents(sum(self.interest.values(), ZERO)),
                            **{k: cents(self.flows[k]) for k in ("income", "expense", "repayment")}})
        self.flows.clear()

    def contribution_value(self):
        if self.invested and self.file.return_rate is None:
            return None
        return cents(self.pos.get(self.strategy, ZERO))

    def run(self):
        self.prepare()
        self.snapshot()
        period = 1
        previous_boundary = self.start
        next_boundary = add_months(self.start, period)
        for day in sorted(self.queue):
            span = max(1, (next_boundary - previous_boundary).days)
            self.accrue(self.day, day, D((day - self.day).days) / span)
            self.day = day
            for _, action, args in sorted(self.queue[day], key=lambda row: row[0]):
                action(*args)
            if day == next_boundary:
                previous_boundary = next_boundary
                period += 1
                next_boundary = add_months(self.start, period)
        positions = self.balances()
        return dict(points=self.points, events=self.events, positions={k: cents(v) for k, v in positions.items()},
                    missing=list(self.notes), interest=self.interest, extra=cents(self.extra), invested=cents(self.invested),
                    contribution_value=self.contribution_value(), accrued_interest={k: v for k,v in self.accrued.items() if v})

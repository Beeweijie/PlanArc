from datetime import date
from decimal import Decimal as D
from unittest import TestCase

from backend.planning.cash_summary import cash_summary
from backend.planning.finance import totals
from backend.domain.models import CashMovement, Record, Scenario
from backend.planning.movements import apply_movement
from backend.planning.timeline import project


OPEN = date(2026, 1, 1)
PAY = date(2026, 2, 1)


def record(rid, kind, subtype, amount, **details):
    return Record(id=rid, name=rid, kind=kind, subtype=subtype, amount=amount, as_of=OPEN, details=details)


def savings():
    bank = record("savings", "Cash", "Savings account", 1000, interest_basis="Periodic",
                  rate_basis="Nominal", interest_frequency="Monthly")
    bank.rate = D(12)
    return bank


def plan(*records):
    return Scenario(name="Review", as_of=OPEN, records=list(records), confirmed_empty_groups=["Expense"])


class CashSummaryTests(TestCase):
    def test_deposit_and_linked_receipt_settle_once(self):
        manual = record("interest", "Income", "Interest", 10, first_payment_date=PAY, linked_asset_id="savings")
        manual.frequency = "Once"
        file = plan(savings(), manual)
        run = project(file, through=PAY)
        self.assertEqual(run["positions"]["savings"], 1010)
        summary = cash_summary(file, 1)
        self.assertEqual((summary["inflow"], summary["interest_received"], summary["net"]), (10, 10, 10))
        self.assertEqual(cash_summary(file, 3)["interest_received"], D("30.30"))
        manual.details.linked_asset_id = None
        self.assertEqual(cash_summary(file, 1)["inflow"], 20)

    def test_linked_posting_replaces_manual_and_generated_interest(self):
        flow = record("int", "Income", "Interest", 10, linked_asset_id="savings", first_payment_date=PAY)
        file = plan(savings(), flow)
        file = apply_movement(file, CashMovement(date=PAY, kind="Income", flow_record_id="int", target_id="savings", amount=11))
        self.assertEqual(project(file, through=PAY)["positions"]["savings"], 1011)
        self.assertEqual(cash_summary(file, 1)["interest_received"], 11)

    def test_actual_settlements_periods_and_transfer_fee(self):
        income = record("income", "Income", "Interest", 10, settled_dates=["2026-01-10", "2026-02-05"])
        rent = record("budget", "Income", "Rent", 900)
        second = record("wallet", "Cash", "Cash on hand", 50)
        file = Scenario(name="Actual", kind="Actual", as_of=date(2026, 2, 10), records=[savings(), second, income, rent])
        for event in [CashMovement(date=date(2026,2,5), kind="Income", amount=12, target_id="savings", flow_record_id="income"),
                      CashMovement(date=date(2026,2,3), kind="Transfer", amount=20, fee=1, source_id="savings", target_id="wallet")]:
            file = apply_movement(file, event)
        short = cash_summary(file, 1)
        self.assertEqual(file.records[0].amount, 1000)
        self.assertEqual((short["start"], short["interest_received"], short["inflow"], short["outflow"], short["net"]),
                         (date(2026,1,11), 12, 12, 1, 11))
        self.assertEqual(cash_summary(file, 3)["inflow"], 22)

    def test_actual_skips_estimates_and_does_not_infer_receipts_from_rates(self):
        assumed = record("est", "Income", "Interest", 10, first_payment_date=PAY, evidence_status="Estimate")
        assumed.frequency = "Once"
        file = Scenario(name="Actual", kind="Actual", as_of=PAY, records=[savings(),assumed])
        result = cash_summary(file, 1)
        self.assertIsNone(result["inflow"])
        self.assertIsNone(result["interest_received"])
        self.assertIsNone(result["net"])
        file.confirmed_empty_groups = ["Income", "Expense"]
        self.assertEqual(cash_summary(file, 1)["net"], 0)

    def test_transaction_date_aud_and_transfer_fees(self):
        foreign = record("usd","Cash","Transaction account",1000,currency="USD",fx_rate="1.6",fx_date=OPEN)
        file = plan(savings(), foreign)
        transfer = CashMovement(date=PAY,kind="Transfer",amount=200,fee=3,source_id="savings",
                                target_id="usd",target_fx_rate="1.5")
        file = apply_movement(file, transfer)
        result = cash_summary(file, 1)
        self.assertEqual((result["inflow"],result["outflow"],result["net"]), (10,3,7))

    def test_loan_interest_is_part_of_the_payment(self):
        loan = record("loan", "Loan", "Principal and interest", 1000, payment_amount=110)
        loan.rate = D(12)
        flow = record("interest", "Expense", "Loan interest", 10, linked_asset_id="loan", first_payment_date=PAY)
        flow.frequency = "Once"
        file = plan(record("cash","Cash","Transaction account",200),loan,flow)
        result = cash_summary(file, 1)
        self.assertEqual((result["outflow"],result["interest_paid"]), (110,10))
        self.assertEqual(project(file, through=PAY)["positions"]["cash"], 90)

    def test_broker_cash_is_classified_once_and_shared_transfers_conserve_value(self):
        broker = record("broker","Investments","Investment account",80000)
        shares = record("etf","Investments","Exchange-traded fund",50000,investment_account_id="broker")
        cash = record("cash","Cash","Brokerage cash",10000,investment_account_id="broker")
        cash.reserved = D(100)
        wallet = record("wallet","Cash","Cash on hand",30)
        file = plan(broker, shares, cash, wallet)
        result = totals(file.records)
        self.assertEqual((result["worth"],result["cash"],result["available_cash"]), (80030,10030,9930))
        self.assertEqual(result["record_amounts"]["broker"],20000)
        moved = apply_movement(file, CashMovement(date=OPEN, kind="Investment purchase", source_id="cash", target_id="etf",amount=100))
        self.assertEqual(totals(moved.records)["worth"],80030)
        self.assertEqual(moved.records[0].amount,80000)

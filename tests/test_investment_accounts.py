from datetime import date
from decimal import Decimal
from unittest import TestCase

from pydantic import ValidationError

from backend.planning.finance import totals
from backend.domain.models import CashMovement, Record, Scenario
from backend.planning.movements import apply_movement
from backend.planning.retirement import retirement_report
from backend.domain.planning_models import RetirementInputs
from backend.planning.timeline import actual_history, project


DAY = date(2026, 7, 1)


def position(key, subtype, amount, *, day=DAY, kind="Investments", **details):
    return Record(id=key, name=key, kind=kind, subtype=subtype, amount=amount, as_of=day, details=details)


def investment_file(*records):
    return Scenario(name="Consultation", kind="Actual", as_of=DAY, records=list(records),
                    confirmed_empty_groups=["Income", "Expense"])


class InvestmentAccountTests(TestCase):
    def test_statement_total_is_counted_once_at_each_stage(self):
        account = position("broker", "Investment account", 80000)
        etf = position("etf", "Exchange-traded fund", 50000, investment_account_id="broker")
        bond = position("bond", "Bonds", 30000, investment_account_id="broker")
        for children, expected in [([], 80000), ([etf], 30000), ([etf, bond], 0)]:
            with self.subTest(expected=expected):
                file = investment_file(account, *children)
                result = totals(file.records)
                self.assertEqual(result["record_amounts"]["broker"], expected)
                self.assertEqual(result["worth"], 80000)
                self.assertEqual(result["cash"], 0)
                self.assertEqual(actual_history([file])[0]["worth"], 80000)
                self.assertEqual(project(file)["points"][-1]["worth"], 80000)
                self.assertEqual(result["investment_accounts"]["broker"]["status"],
                                 "Reconciled" if not expected else "Breakdown pending")

    def test_stale_missing_and_excessive_holdings(self):
        broker = position("broker", "Investment account", 100)
        for holding in [position("etf", "Shares", None, investment_account_id="broker"),
                        position("etf", "Shares", 100, day=date(2026, 6, 1), investment_account_id="broker")]:
            result = totals([holding, broker])
            self.assertFalse(result["incomplete_assets"])
            self.assertEqual(result["worth"], 100)
            self.assertEqual(result["investment_accounts"]["broker"]["pending_ids"], ["etf"])
            self.assertEqual(result["record_amounts"]["broker"], 100)
        result = totals([broker, position("etf", "Shares", 101, investment_account_id="broker")])
        self.assertTrue(result["incomplete_assets"])
        self.assertEqual(result["investment_accounts"]["broker"]["difference"], -1)
        self.assertIsNone(result["investment_accounts"]["broker"]["total"])

    def test_holdings_valuation_client_share_and_missing_statement(self):
        broker = position("broker", "Investment account", None, valuation_method="Holdings total")
        etf = position("etf", "Shares", 200, investment_account_id="broker", currency="USD",
                       fx_rate="1.5", fx_date=DAY, ownership_pct=50, ownership_basis="Whole asset")
        self.assertTrue(totals([broker])["incomplete_assets"])
        self.assertEqual(totals([broker, etf])["investment_accounts"]["broker"]["total"], 150)
        broker = position("broker", "Investment account", None)
        self.assertTrue(totals([broker, etf])["incomplete_assets"])
        broker.amount = Decimal(0)
        self.assertEqual(totals([broker])["investment_accounts"]["broker"]["total"], 0)
        # Legacy free-text references do not create links by name.
        legacy = position("legacy", "Shares", 100, holding_account="broker")
        broker.amount = Decimal(150)
        self.assertEqual(totals([broker, legacy])["worth"], 250)

    def test_only_holdings_and_accounts_in_this_file_can_be_linked(self):
        with self.assertRaises(ValidationError):
            investment_file(position("etf", "Shares", 1, investment_account_id="absent"))
        with self.assertRaises(ValidationError):
            investment_file(position("broker", "Investment account", 100, investment_account_id="broker"))
        with self.assertRaises(ValidationError):
            investment_file(position("bank", "Savings account", 20, kind="Cash", investment_account_id="broker"),
                            position("broker", "Investment account", 100))

    def test_same_day_trade_changes_statement_and_holding_together(self):
        broker = position("broker", "Investment account", 80000)
        etf = position("etf", "Shares", 50000, investment_account_id="broker")
        cash = position("bank", "Savings account", 1000, kind="Cash")
        file = investment_file(broker, etf, cash)
        event = CashMovement(kind="Investment purchase", amount=300, date=DAY, source_id="bank", target_id="etf")
        traded = apply_movement(file, event)
        result = totals(traded.records)
        self.assertEqual(result["worth"], 81000)
        self.assertEqual(result["investment_accounts"]["broker"]["statement"], 80300)
        self.assertEqual(result["record_amounts"]["broker"], 30000)
        self.assertEqual(apply_movement(traded, event), traded)

    def test_retirement_funding_can_use_a_whole_account_or_one_holding(self):
        file = investment_file(position("broker", "Investment account", 80000),
                               position("etf", "Shares", 50000, investment_account_id="broker", growth_rate=0))
        for start in [DAY, date(2027, 7, 1)]:
            for ids, expected in [(["broker"], 80000), (["etf"], 50000), (["broker", "etf"], None)]:
                with self.subTest(start=start, ids=ids):
                    file.planning.retirement = RetirementInputs(
                        retirement_date=start, years=1, annual_target=1000, inflation_pct=0, net_return_pct=0,
                        pension_status="No payment assumed", income_reviewed=True, funding_reviewed=True,
                        funding_accounts=[{"record_id": rid} for rid in ids])
                    result = retirement_report(file)
                    self.assertEqual(result["opening_capital"], expected)
                    self.assertEqual(bool(result["issues"]), expected is None)

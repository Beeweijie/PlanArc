from decimal import Decimal
from unittest import TestCase
from backend.samples.adviser import example
from backend.planning.finance import totals
from backend.planning.reports import preview
from backend.domain.models import Record


class FinancialFileTests(TestCase):
    def setUp(self):
        self.client = example()
        self.plan = self.client.plans[1]

    def test_emergency_reserve_is_part_of_cash_only_once(self):
        result = totals(self.client.records)
        self.assertEqual(result["cash"], 32400)
        self.assertEqual(result["reserve"], 20000)
        self.assertEqual(result["worth"], 549200)
        self.assertEqual(result["surplus"], 1500)

    def test_missing_loan_rate_keeps_contributions_available(self):
        result = preview(self.plan, self.client.records)
        self.assertIsNone(result["interest_saved"])
        self.assertEqual(result["invested"], 6000)
        self.assertIsNone(result["investment_value"])

    def test_zero_return_and_zero_loan_rate_are_known_values(self):
        self.plan.return_rate = Decimal(0)
        self.client.records[5].rate = Decimal(0)
        result = preview(self.plan, self.client.records)
        self.assertEqual(result["interest_saved"], 0)
        self.assertEqual(result["investment_value"], 6000)

    def test_assumptions_apply_to_month_end_contributions(self):
        self.plan.return_rate = Decimal("5")
        self.client.records[5].rate = Decimal("5.89")
        result = preview(self.plan, self.client.records)
        monthly_rate = 1.05 ** (1 / 12) - 1
        expected = 500 * ((1 + monthly_rate) ** 12 - 1) / monthly_rate
        self.assertAlmostEqual(float(result["investment_value"]), expected, places=2)
        self.assertGreater(result["interest_saved"], 0)

    def test_fortnightly_income_and_missing_expenses(self):
        income = Record(name="Pay", kind="Income", frequency="Fortnightly", amount=1200)
        self.assertEqual(totals([income])["income"], 2600)
        self.assertFalse(totals([income])["cash_flow_ready"])
        self.assertIsNone(preview(self.plan, [income])["unallocated"])

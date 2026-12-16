from datetime import date
from decimal import Decimal as D
from unittest import TestCase

from backend.planning.cash_summary import cash_summary
from backend.planning.finance import totals
from backend.domain.models import Record
from backend.domain.planning_models import SpendingGoal
from backend.financial_files.schemas import NewFile
from backend.financial_files.service import copy_or_create
from backend.planning.reports import planning_summary
from backend.planning.retirement import retirement_report
from backend.samples.retirement import retirement_example, retirement_outlook_example
from backend.planning.timeline import actual_history, baseline, forecast, project


class RetirementReviewTests(TestCase):
    def setUp(self):
        self.old, self.actual, self.plan = retirement_example().plans

    def test_statement_totals_and_two_sided_movements(self):
        f = self.actual
        amounts = totals(f.records, f.as_of)
        self.assertEqual((amounts["assets"], amounts["debt"], amounts["worth"]), (1222500, 22000, 1200500))
        self.assertEqual((amounts["cash"], amounts["reserve"], amounts["available_cash"]), (50500, 10000, 40500))
        account = amounts["investment_accounts"]["broker"]
        self.assertEqual((account["classified"], account["difference"], account["status"]), (75000, 0, "Reconciled"))
        self.assertEqual(amounts["surplus"], 0)
        summary = cash_summary(f, 1)
        self.assertEqual(summary["inflow"], D("849.20")*2+2000+D("57.21"))
        self.assertEqual(summary["outflow"], 3050+500+100+100)
        self.assertEqual(summary["interest_paid"], D("17.18")+18+15)
        self.assertEqual(summary["interest_received"], D("57.21"))
        self.assertEqual(summary["net"], D("5.61"))
        old = {r.id:r.amount for r in self.old.records}
        new = {r.id:r.amount for r in f.records}
        self.assertEqual(old["everyday"]+3*D("849.20")+2000-3750-D("942.79"), new["everyday"])
        self.assertEqual(old["savings"]+D("942.79")+D("57.21"), new["savings"])
        self.assertEqual(old["super"]+D("1145.19")-2000, new["super"])
        for key, paid, interest in [("mortgage",500,D("17.18")),("personal",100,18),("card",100,15)]:
            self.assertEqual(old[key]-paid+interest, new[key])

    def test_pension_tests_and_independent_funding(self):
        for file, expected_draw in [(self.actual,24000),(self.plan,27000)]:
            report = planning_summary(file)
            r = report["retirement"]
            self.assertFalse(r["issues"])
            check = r["pension_check"]
            self.assertFalse(check["issues"])
            self.assertEqual(check["financial_assets"], 440500)
            self.assertEqual(check["assessable_assets"], 462500)
            self.assertEqual(check["deemed_income"], D("15182.75"))
            self.assertEqual((check["income_test"],check["asset_test"]), (D("1058.72"),D("849.20")))
            first = r["first_year"]
            self.assertEqual(first["super_opening"], 300000)
            self.assertEqual(first["government"], D("849.20")*26)
            self.assertEqual(first["super_draw"], expected_draw)
            self.assertEqual(first["funded_spending"], expected_draw+D("22079.20"))
            self.assertEqual(r["recorded_payments"], dict(government=D("22079.20"), super_draw=expected_draw))
            self.assertEqual(first["other_income"], 0)
            self.assertEqual(r["lifetime_shortfall"], 0)
            self.assertEqual(len(r["rows"]), 5)
            self.assertEqual(report["tax"]["concessional"], 480+250+300)
            self.assertEqual(report["tax"]["super_tax"], D("154.50"))
        next(r for r in self.plan.records if r.id=="super").amount += 10000
        revised = retirement_report(self.plan)
        self.assertTrue(revised["pension_check"]["issues"])
        self.assertLess(revised["pension_check"]["fortnight"], D("849.20"))
        self.assertEqual(retirement_report(self.actual)["first_year"]["super_opening"], 300000)

    def test_household_change_marks_historical_worksheet_out_of_scope(self):
        self.actual.planning.retirement.household = "Partnered"
        self.actual.planning.retirement.residence = "Other or unconfirmed"
        result = retirement_report(self.actual)
        self.assertNotIn("fortnight", result["pension_check"])
        self.assertTrue(result["pension_check"]["issues"])
        self.assertTrue(result["rows"])  # The separate scenario assumption is retained.

    def test_changing_a_record_exposes_the_difference_with_the_saved_budget(self):
        receipt = next(r for r in self.plan.records if r.id == "super-income")
        receipt.details.net_amount = receipt.details.gross_amount = receipt.amount = D(2100)
        r = retirement_report(self.plan)
        self.assertEqual(r["recorded_payments"]["super_draw"], 25200)
        self.assertEqual(r["first_year"]["super_draw"], 27000)

    def test_outlook_distinguishes_super_exhaustion_from_unfunded_spending(self):
        baseline, travel = [retirement_report(f) for f in retirement_outlook_example().plans[:2]]
        for result in (baseline, travel):
            self.assertFalse(result["issues"])
            self.assertEqual(len(result["rows"]), 27)
            self.assertLess(result["super_depleted_date"], result["first_shortfall_date"])
            self.assertEqual(result["rows"][1]["spending_sources"]["government"], 0)
            self.assertGreater(result["rows"][2]["spending_sources"]["government"], 0)
            for row in result["rows"]:
                parts = row["spending_sources"].values()
                self.assertGreaterEqual(min(parts), 0)
                self.assertEqual(sum(parts) + row["gap"], row["target"])
        self.assertLess(travel["first_shortfall_date"], baseline["first_shortfall_date"])
        for row in travel["rows"]:
            self.assertAlmostEqual(row["target"] / row["spending_price_factor"], D(52000), places=2)

    def test_meeting_plan_retains_baseline_and_five_year_travel_budget(self):
        client = retirement_outlook_example()
        actual = client.plans[0]
        meeting = client.meetings[0]
        request = NewFile(id="meeting-trial", name="Five years of travel", kind="Plan", as_of=actual.as_of,
                          source_id=actual.id, source_version=actual.version, meeting_id=meeting.id)
        updated = copy_or_create(client, request)
        plan = updated.plans[-1]
        self.assertIs(copy_or_create(updated, request), updated)
        self.assertEqual(plan.copied_version, actual.version)
        for annual, depletion, gap in [(10000, 79, 83), (6000, 80, 84)]:
            plan.planning.retirement.goals[0].annual_amount = D(annual)
            report = retirement_report(plan)
            for index, row in enumerate(report["rows"]):
                extra = annual if index < 5 else 0
                self.assertEqual(row["goals_today"], extra)
                self.assertAlmostEqual(row["target"] / row["spending_price_factor"], D(40500 + extra), places=2)
                self.assertEqual(sum(row["spending_sources"].values()) + row["gap"], row["target"])
            self.assertEqual(report["super_depleted_date"].year - 1971, depletion)
            self.assertEqual(report["first_shortfall_date"].year - 1971, gap)
        self.assertEqual(meeting.goals[0].annual_amount, 10000)
        self.assertEqual(actual.planning.retirement.goals, [])

    def test_overlapping_and_future_goals_use_their_own_retirement_years(self):
        plan = retirement_outlook_example().plans[0]
        settings = plan.planning.retirement
        settings.one_off = D(1200)
        settings.goals = [SpendingGoal(name="Travel", annual_amount=5000, start_year=2, duration=2),
                          SpendingGoal(name="Home work", annual_amount=2000, start_year=3, duration=1),
                          SpendingGoal(name="Later goal", annual_amount=8000, start_year=30, duration=2)]
        result = retirement_report(plan)
        self.assertEqual([r["goals_today"] for r in result["rows"][:4]], [0, 5000, 7000, 0])
        self.assertEqual([r["one_off_today"] for r in result["rows"][:2]], [1200, 0])
        self.assertEqual(result["target_nominal"], result["first_year"]["target"])

    def test_missing_super_return_requires_confirmation_for_future_opening(self):
        file = retirement_outlook_example().plans[0]
        fund = next(r for r in file.records if r.id == "super")
        fund.details.growth_rate = None
        fund.details.return_tax_basis = None
        self.assertEqual(retirement_report(file)["rows"], [])
        fund.details.growth_rate = D(0)
        self.assertEqual(len(retirement_report(file)["rows"]), 27)

    def test_excess_super_draw_is_only_counted_when_it_funds_spending(self):
        settings = self.actual.planning.retirement
        settings.inflation_pct = settings.net_return_pct = D(0)
        settings.annual_target = D(20000)
        settings.income_sources[0].annual_net = D(25000)
        settings.income_sources[0].to_year = 1
        first, second = retirement_report(self.actual)["rows"][:2]
        self.assertGreater(first["withdrawals"], 0)
        self.assertEqual(first["spending_sources"]["super"], 0)
        self.assertEqual(first["spending_sources"]["government"], 20000)
        self.assertGreater(second["spending_sources"]["other_funds"], 0)
        self.assertEqual(sum(second["spending_sources"].values()), 20000)

    def test_interest_projection_and_no_double_count(self):
        run = project(self.plan)
        self.assertFalse(run["missing"])
        for kind, expected in [("Bond coupon",400),("Super withdrawal",27000),("Deposit maturity",20000)]:
            self.assertEqual(sum(e["amount"] for e in run["events"] if e["kind"] == kind), expected)
        points = baseline(self.actual)
        self.assertEqual(points[0]["worth"], 1200500)
        self.assertEqual(len(points), 13)
        self.assertEqual(points[-1]["worth"], D("1214504.35"))
        self.assertEqual(points[1]["drivers"]["Super withdrawal"], 2000)
        self.assertLess(forecast(self.plan)[-1]["worth"], points[-1]["worth"])
        self.assertEqual(len(actual_history([self.old,self.actual,self.plan])), 2)
        home = next(r for r in self.actual.records if r.id=="home")
        home.details.growth_rate = None
        self.assertIsNone(baseline(self.actual, hold_flat=False)[1]["worth"])
        flat_month = baseline(self.actual)[1]
        self.assertIsNotNone(flat_month["worth"])
        self.assertEqual(flat_month["property"], home.amount)
        self.assertIsNone(home.details.growth_rate)

    def test_worksheet_requires_supported_inputs(self):
        self.actual.records.append(Record(name="Rental", kind="Property", subtype="Investment property",
                                           as_of=date(2026,12,10), amount=750000))
        check = retirement_report(self.actual)["pension_check"]
        self.assertTrue(check["issues"])
        self.assertNotIn("fortnight",check)

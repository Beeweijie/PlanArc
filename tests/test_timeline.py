from datetime import date
from decimal import Decimal
from unittest import TestCase
from fastapi import HTTPException

from backend.samples.adviser import example
from backend.samples.wealth_history import wealth_history_example
from backend.domain.models import Record, Scenario
from backend.planning.timeline import actual_history, baseline, forecast
from backend.planning.routes import check_forecast_period
from backend.planning.schedule import retirement_start


class TimelineTests(TestCase):
    def test_retirement_super_compounds_net_contributions_and_preserves_plan_term(self):
        file = wealth_history_example().plans[-1]
        target = retirement_start(file.planning.retirement)
        self.assertEqual(target, date(2036, 12, 10))
        points = baseline(file, through=target)
        self.assertEqual((len(points), points[-1]["date"], points[-1]["age"]), (121, target, 65))
        monthly_rate = Decimal("1.05") ** (Decimal(1) / 12) - 1
        growth = Decimal("1.05") ** 10
        expected = Decimal(138500) * growth + 850 * (growth - 1) / monthly_rate
        self.assertEqual(points[-1]["super"], round(expected, 2))
        self.assertEqual(points[-1]["real_super"], round(expected / Decimal("1.025") ** 10, 2))
        self.assertEqual(file.years, 1)
        self.assertEqual(len(baseline(file)), 13)

    def test_explicit_retirement_date_stops_between_paydays(self):
        file = wealth_history_example().plans[-1]
        settings = file.planning.retirement
        settings.retirement_date = date(2027, 1, 15)
        target = retirement_start(settings)
        points = forecast(file, through=target)
        self.assertEqual([p["date"] for p in points], [file.as_of, date(2027, 1, 10), target])
        self.assertNotIn("Super contribution", points[-1]["drivers"])
        self.assertGreater(points[-1]["super"], points[-2]["super"])
        self.assertLess(points[-1]["real_super"], points[-1]["super"])
        for invalid in (date(2026, 12, 9), date(2146, 12, 11)):
            with self.assertRaises(HTTPException):
                check_forecast_period(file, invalid)

    def test_retirement_projection_requires_a_super_return_including_explicit_zero(self):
        file = wealth_history_example().plans[-1]
        fund = next(r for r in file.records if r.kind == "Super")
        fund.details.growth_rate = fund.details.return_tax_basis = None
        end = date(2027, 12, 10)
        opening, *future = forecast(file, through=end)
        self.assertEqual(opening["super"], 138500)
        self.assertIsNone(future[-1]["real_super"])
        self.assertIsNone(future[-1]["super"])
        fund.details.growth_rate = Decimal(0)
        self.assertEqual(forecast(file, through=end)[-1]["super"], 138500 + 12 * 850)

    def test_multi_year_reviews_anchor_both_forecast_measures(self):
        files = wealth_history_example().plans
        history = actual_history(files)
        self.assertEqual([p["age"] for p in history], [42, 45, 49, 52, 55])
        self.assertEqual([p["date"].year for p in history], [2014, 2017, 2021, 2024, 2026])
        self.assertEqual([p["worth"] for p in history], [203100, 311400, 344000, 464300, 549200])
        opening, *months = baseline(files[-1])
        self.assertEqual(len(months), 12)
        for key in ("date", "assets", "debt", "worth"):
            self.assertEqual(opening[key], history[-1][key])
        end = months[-1]
        self.assertEqual(end["assets"] - end["debt"], end["worth"])
        for key in ("assets", "worth"):
            self.assertEqual(opening["real_" + key], opening[key])
            self.assertEqual(end["real_" + key], round(end[key] / Decimal("1.025"), 2))
        self.assertEqual(end["assets"], Decimal("1030280.02"))

    def test_inflation_applies_to_future_values_and_preserves_unknowns(self):
        file = wealth_history_example().plans[-1]
        for rate in (None, Decimal(0), Decimal(-2)):
            file.planning.retirement.inflation_pct = rate
            month = baseline(file)[1]
            if rate is None:
                self.assertIsNone(month["real_assets"])
                self.assertIsNotNone(month["assets"])
            else:
                factor = (1 + rate / 100) ** (Decimal(31) / 365)
                self.assertEqual(month["real_worth"], round(month["worth"] / factor, 2))
        next(r for r in file.records if r.id == "savings").rate = None
        month = baseline(file)[1]
        self.assertTrue(all(month[k] is None for k in ("assets", "real_assets", "worth", "real_worth")))

    def test_only_dated_actual_files_contribute_once_per_date(self):
        client = example()
        actual = client.plans[-1]
        old = actual.model_copy(update={"id": "old", "as_of": date(2025, 12, 10)})
        revised = actual.model_copy(update={"id": "revised"}, deep=True)
        revised.records[0].amount += 100
        blank = actual.model_copy(update={"as_of": date(2027, 1, 1), "records": []})
        points = actual_history([*client.plans, old, revised, blank])
        self.assertEqual([p["file_id"] for p in points], ["old", "revised"])
        self.assertEqual(points[1]["worth"] - points[0]["worth"], 100)
        self.assertEqual(points[1]["cash"], 32400)

    def test_missing_amount_breaks_only_affected_series_and_net_worth(self):
        actual = example().plans[-1]
        actual.records.append(Record(name="Term deposit", kind="Cash", subtype="Term deposit", amount=700))
        actual.records[0].amount = None
        point = actual_history([actual])[0]
        self.assertIsNone(point["property"])
        self.assertIsNone(point["worth"])
        self.assertEqual((point["cash"], point["deposits"], point["super"]), (32400, 700, 138500))

    def test_project_plan_independently_and_do_not_double_count_allocations(self):
        client = example()
        plan = client.plans[1]
        plan.as_of = date(2024, 1, 31)
        plan.records[1].amount += 900
        plan.records[5].amount = Decimal("1500")
        start, feb, march, *rest = forecast(plan)
        self.assertEqual((feb["date"], march["date"]), (date(2024, 2, 29), date(2024, 3, 31)))
        self.assertEqual(start["cash"] - actual_history(client.plans)[0]["cash"], 900)
        self.assertEqual((feb["debt"], march["debt"]), (500, 0))
        self.assertEqual((feb["cash"], march["cash"]), (start["cash"], start["cash"] + 500))
        self.assertEqual(march["investments"] - start["investments"], 1000)
        self.assertEqual(march["worth"] - start["worth"], 3000)
        self.assertEqual(len(rest), 10)
        self.assertEqual(plan.records[5].amount, 1500)

    def test_forecast_growth_and_cash_flow_gaps(self):
        plan = Scenario(name="Portfolio", as_of=date(2025, 2, 1), return_rate=10,
                        records=[Record(name="Portfolio", kind="Investments", amount=1000)])
        points = forecast(plan)
        self.assertEqual(points[-1]["investments"], 1100)
        self.assertIsNone(points[-1]["cash"])
        self.assertIsNone(points[-1]["worth"])
        self.assertEqual(points[0]["worth"], 1000)
        plan.records = []
        self.assertEqual(forecast(plan), [])

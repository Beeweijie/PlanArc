from datetime import date
from decimal import Decimal as D
from unittest import TestCase

from backend.planning.finance import totals
from backend.planning.reports import preview
from backend.domain.models import CashMovement, Record, Scenario
from backend.planning.movements import apply_movement
from backend.planning.reports import planning_summary
from backend.planning.timeline import project


DAY = date(2026, 1, 1)
END = date(2027, 1, 1)


def account(rid, kind, amount, subtype="", details=None, **fields):
    return Record(id=rid, name=rid.title(), kind=kind, subtype=subtype, amount=amount,
                  as_of=DAY, details=details or {}, **fields)


def file(records, **fields):
    return Scenario(name="Review", as_of=DAY, records=records, confirmed_empty_groups=["Income", "Expense"], **fields)


class ModuleWorkflowTests(TestCase):
    def test_share_and_internal_offset_transfer(self):
        plan = file([account("bank", "Cash", 50000), account("offset", "Cash", 10000, "Mortgage offset", related="loan",
                             details={"offset_pct":100}), account("td", "Cash", 20000, "Term deposit"),
                     account("house", "Property", 600000, details={"ownership_basis":"Whole asset", "ownership_pct":50}),
                     account("fund", "Investments", 30000), account("super", "Super", 100000),
                     account("loan", "Loan", 180000, rate=6)])
        event = CashMovement(id="internal", date=DAY, kind="Transfer", source_id="bank", target_id="offset", amount=10000)
        moved = apply_movement(plan, event)
        self.assertEqual(totals(moved.records)["worth"], 330000)
        self.assertEqual(totals(plan.records)["worth"], 330000)
        self.assertEqual(moved.records[0].amount, 40000)
        self.assertEqual(apply_movement(moved, event), moved)
        one_day = date(2026, 1, 2)
        saved = project(plan, through=one_day)["accrued_interest"]["loan"] - project(moved, through=one_day)["accrued_interest"]["loan"]
        self.assertEqual(saved.quantize(D(".01")), D("1.64"))

    def test_zero_interest_normal_amortisation(self):
        p = file([account("bank", "Cash",12000), account("loan","Loan",12000,"Principal and interest",rate=0,years=1)])
        end = project(p)["points"][-1]
        self.assertEqual((end["cash"], end["debt"], end["worth"]), (0, 0, 0))

    def test_maturity_returns_principal_and_interest_once(self):
        p = file([account("bank","Cash",0), account("td","Cash",10000,"Term deposit",
                  {"maturity_action":"Pay to bank","payment_account_id":"bank"}, maturity=END,rate=5)])
        end = project(p)["points"][-1]
        self.assertEqual((end["deposits"],end["cash"],end["worth"]), (0,10500,10500))

    def test_full_position_separate_from_new_contributions(self):
        p = file([account("etf","Investments",10000)],return_rate=10)
        result=preview(p,p.records)
        self.assertEqual(result["ending_position"]["investments"],11000)
        self.assertEqual(result["investment_value"],0)
        self.assertEqual(project(p)["points"][-1],result["ending_position"])

    def test_distribution_cash_and_reinvestment(self):
        for mode,asset,bank in [("Cash",10500,200),("Reinvest",10700,0)]:
            with self.subTest(mode=mode):
                p=file([account("bank","Cash",0), account("etf","Investments",10000,details={
                    "growth_rate":5,"return_basis":"Price growth plus distributions",
                    "distribution_mode":mode,"distribution_date":END,"distribution_amount":200})])
                end=project(p)["points"][-1]
                self.assertEqual((end["investments"],end["cash"],end["worth"]),(asset,bank,10700))

    def test_bond_redemption(self):
        p=file([account("bank","Cash",0), account("bond","Investments",980,"Bonds",
               {"face_value":1000,"coupon_rate":5,"payment_frequency":"Annually"},maturity=END)])
        end=project(p)["points"][-1]
        self.assertEqual((end["cash"],end["investments"]),(1050,0))

    def test_super_withdrawal_and_extra_repayment_cap(self):
        p=file([account("bank","Cash",6000),account("pension","Super",100000,"Account-based pension",
             {"drawdown_amount":500,"drawdown_frequency":"Monthly","growth_rate":0}),
             account("loan","Loan",1000,rate=0,details={"payment_amount":0})],mortgage=500,loan_id="loan")
        run=project(p)
        end=run["points"][-1]
        self.assertEqual((end["super"],end["cash"],end["debt"],run["extra"]),(94000,11000,0,1000))

    def test_sale_settlement_and_pre_discount_gain(self):
        p=file([account("bank","Cash",0),account("house","Property",600000,details={"sale_date":END,
                "contract_date":"2026-12-15","sale_price":660000,"selling_costs":20000,"cost_base":500000}),
                account("loan","Loan",180000,rate=0,related="house",details={"payment_amount":0})])
        run=project(p)
        self.assertEqual(run["points"][-1]["worth"],460000)
        self.assertEqual(next(e["amount"] for e in run["events"] if e["kind"]=="Capital gain"),140000)

    def test_cash_card_purchase_then_repayment(self):
        p=file([account("bank","Cash",600),account("card","Loan",0,"Credit card",rate=0,details={"payment_amount":0})])
        for kind, source in [("Card purchase",None),("Card repayment","bank")]:
            p=apply_movement(p,CashMovement(kind=kind,date=DAY,source_id=source,target_id="card",amount=100))
        self.assertEqual([r.amount for r in p.records],[500,0])
        self.assertEqual(project(p)["points"][-1]["worth"],500)

    def test_phase_transfer_conserves_capital_and_requires_verified_room(self):
        p=file([account("acc","Super",100000,"Accumulation",{"pension_start_date":END,
               "pension_transfer_amount":60000,"pension_access_date":DAY,"release_evidence":"Reviewed",
               "available_transfer_room":80000,"retirement_account_id":"pen","growth_rate":0}),
               account("pen","Super",0,"Account-based pension",{"growth_rate":0})])
        self.assertEqual(project(p)["positions"],{"acc":40000,"pen":60000})
        p.records[0].details.available_transfer_room = None
        self.assertIsNone(project(p)["points"][-1]["super"])

    def test_unit_priced_trade_and_fee(self):
        p=file([account("bank","Cash",2000), account("stock","Investments",1000,units=100,price=10)])
        p=apply_movement(p,CashMovement(kind="Investment purchase",source_id="bank",target_id="stock",
             date=DAY,amount=500,fee=5))
        self.assertEqual((p.records[0].amount,p.records[1].units),(1495,150))
        p=apply_movement(p,CashMovement(kind="Investment sale",source_id="stock",target_id="bank",
             date=DAY,amount=540,book_value=500,fee=5))
        self.assertEqual((p.records[0].amount,p.records[1].units),(2030,100))

    def test_gross_fund_return_and_fee_basis(self):
        p=file([account("acc","Super",10000,"Accumulation",{"growth_rate":10,"return_tax_basis":"Gross",
               "fund_earnings_tax_rate":15,"fees_in_return":True,"annual_fee":100})])
        self.assertEqual(project(p)["points"][-1]["super"],10850)

    def test_dated_fx_is_required_for_a_personal_subtotal(self):
        r=account("cash","Cash",1000,details={"currency":"USD","fx_rate":"1.5",
                  "ownership_basis":"Whole asset","ownership_pct":25})
        self.assertTrue(totals([r])["incomplete_assets"])
        r.details.fx_date=DAY
        self.assertEqual(totals([r])["worth"],375)

    def test_assessment_replaces_estimate_only_on_its_actual(self):
        p=file([],kind="Actual",planning={"tax":{"fy_start":2025,"assessment_fy":2025,
            "assessment_date":"2026-10-01","assessed_liability":3500}})
        self.assertEqual(planning_summary(p)["tax"]["personal_tax"],3500)
        p.kind="Plan"
        self.assertIsNone(planning_summary(p)["tax"]["personal_tax"])

    def test_gross_salary_sacrifice_separates_personal_and_fund_tax(self):
        base=file([account("bank","Cash",0),account("fund","Super",0,details={"fund_tax_rate":15}),
            account("pay","Income",90000,"Employment",{"amount_basis":"Gross","tax_treatment":"Taxable",
            "tax_withheld":20000,"super_account_id":"fund","first_payment_date":"2026-08-01"},frequency="Once")],
            planning={"tax":{"fy_start":2026,"reviewed":True,"residency":"Full-year resident","medicare":"Exempt"}})
        alt=base.model_copy(deep=True)
        alt.records[-1].details.salary_sacrifice=D(1000)
        before=planning_summary(base)["tax"]
        after=planning_summary(alt)["tax"]
        self.assertEqual(after["taxable_income"]-before["taxable_income"],-1000)
        self.assertEqual(after["personal_tax"]-before["personal_tax"],-300)
        self.assertEqual(after["after_tax_cash"]-before["after_tax_cash"],-700)
        self.assertEqual(after["super_tax"],150)
        self.assertEqual(project(alt)["points"][-1]["super"],850)

    def test_employer_super_is_separate_from_bank_pay_and_survives_linked_postings(self):
        pay = account("pay", "Income", 4000, "Employment",
                      {"amount_basis": "Gross", "tax_withheld": 650, "employer_super": 480,
                       "salary_sacrifice": 250, "super_account_id": "fund", "first_payment_date": "2026-08-01"},
                      frequency="Once")
        self.assertTrue(pay.details.employer_super_applies)
        p = file([account("bank", "Cash", 0), account("fund", "Super", 0, details={"fund_tax_rate": 15}), pay])
        self.assertEqual(project(p)["positions"]["bank"], 3100)
        p.events = [CashMovement(kind="Income", date="2026-08-01", amount=3100, target_id="bank", flow_record_id="pay")]
        run = project(p)
        self.assertEqual(run["positions"]["bank"], 3100)
        self.assertEqual(run["positions"]["fund"], D("620.50"))
        self.assertEqual([e["amount"] for e in run["events"] if e["kind"] == "Super contribution"], [730])

    def test_confirmed_super_with_unknown_amount_and_explicit_no(self):
        from pydantic import ValidationError
        from backend.domain.record_details import RecordDetails
        self.assertIsNone(RecordDetails().employer_super_applies)
        self.assertFalse(RecordDetails(employer_super=0).employer_super_applies)
        with self.assertRaises(ValidationError):
            RecordDetails(employer_super_applies=False, employer_super=480)
        pay = account("pay", "Income", 4000, "Employment", {
            "amount_basis": "Gross", "tax_withheld": 650, "salary_sacrifice": 250, "employer_super_applies": True,
            "tax_treatment": "Taxable", "first_payment_date": "2026-08-01", "super_account_id": "fund"}, frequency="Once")
        p = file([account("bank", "Cash", 0), account("fund", "Super", 0, details={"fund_tax_rate": 15}), pay],
                 planning={"tax":{"fy_start":2026,"reviewed":True}})
        self.assertIsNone(project(p)["positions"]["fund"])
        self.assertEqual(project(p)["positions"]["bank"], 3100)
        report = planning_summary(p)["tax"]
        self.assertIsNone(report["concessional"])
        self.assertIsNone(report["super_tax"])
        p.records[-1].details.employer_super_applies = False
        self.assertEqual(project(p)["positions"]["fund"], D("212.50"))
        self.assertEqual(planning_summary(p)["tax"]["concessional"], 250)

    def test_retirement_inflation_and_zero_real_rate(self):
        p=file([account("bank","Cash",30000)],planning={"retirement":{"retirement_date":DAY,"years":3,
               "annual_target":10000,"inflation_pct":0,"net_return_pct":0,"income_reviewed":True,
               "funding_reviewed":True,"pension_status":"No payment assumed","funding_accounts":[{"record_id":"bank"}]}})
        report=planning_summary(p)["retirement"]
        self.assertEqual((report["target_capital"], report["closing_capital"], report["lifetime_shortfall"]),(30000,0,0))
        p.planning.retirement=type(p.planning.retirement)(retirement_date=date(2028,1,1), years=1,annual_target=40000,
            inflation_pct=2,net_return_pct=2,income_reviewed=True,pension_status="No payment assumed",
            income_sources=[{"name":"Lease","kind":"Net rent","annual_net":35000}])
        report=planning_summary(p)["retirement"]
        self.assertEqual((report["target_nominal"],report["required_draw"]),(41616,6616))

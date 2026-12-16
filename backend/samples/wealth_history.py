"""Five adviser reviews of a fictional client approaching retirement."""
from datetime import date

from backend.domain.models import Client, Record, Scenario
from backend.domain.snapshots import sync_current_position


def review(file_id, stamp, title, *, home, bank, savings, etf, super_balance, mortgage,
           loan_rate, term, salary, super_payment, living, repayment):
    day = date.fromisoformat(stamp)

    def record(rid, name, kind, subtype, amount, **fields):
        return Record(id=rid, name=name, kind=kind, subtype=subtype, amount=amount,
                      as_of=day, source="Fictional adviser review", **fields)

    return Scenario(
        id=file_id, name=title, kind="Actual", as_of=day,
        planning={"retirement": {"date_of_birth": "1971-12-10", "retirement_age": 65, "inflation_pct": "2.5"}},
        records=[
            record("home", "Primary residence", "Property", "Owner occupied", home,
                   details=dict(growth_rate=3, assumption_source="Illustrative nominal home price growth.")),
            record("bank", "Everyday account", "Cash", "Transaction account", bank, rate=0),
            record("savings", "Savings account", "Cash", "Savings account", savings, rate=3),
            record("etf", "Diversified ETF", "Investments", "Exchange-traded fund", etf,
                   details=dict(growth_rate=5, return_basis="Total return", distribution_mode="Reinvest")),
            record("super", "Balanced super fund", "Super", "Accumulation", super_balance,
                   details=dict(growth_rate=5, return_tax_basis="Net", fees_in_return=True,
                                fund_tax_rate=15)),
            record("mortgage", "Home loan", "Loan", "Principal and interest", mortgage,
                   rate=loan_rate, years=term, related="home"),
            record("salary", "Take-home salary", "Income", "Employment", salary,
                   details=dict(amount_basis="Net", employer_super=super_payment, super_account_id="super")),
            record("living", "Household spending", "Expense", "Living costs", living),
            record("repayment", "Scheduled home loan payment", "Expense", "Loan repayments", repayment, related="mortgage"),
        ],
    )


def wealth_history_example():
    # Preserve the original file IDs so that saved links and copies keep their source.
    client = Client(id="casey-wealth-demo", name="Casey Lin (Forecast Demo)", plans=[
        review("review-2025-12-10", "2014-06-18", "First financial review",
               home=500000, bank=5100, savings=9400, etf=17800, super_balance=34800,
               mortgage=364000, loan_rate=5.1, term=30, salary=4800, super_payment=420, living=2400, repayment=2000),
        review("review-2026-03-10", "2017-10-24", "Savings and investment review",
               home=555000, bank=6800, savings=12100, etf=28300, super_balance=51200,
               mortgage=342000, loan_rate=4.5, term=27, salary=5600, super_payment=480, living=2900, repayment=1950),
        review("review-2026-06-10", "2021-03-16", "Home renovation and refinance",
               home=665000, bank=6100, savings=14700, etf=42600, super_balance=83600,
               mortgage=468000, loan_rate=3.2, term=28, salary=6700, super_payment=620, living=3400, repayment=2150),
        review("review-2026-09-10", "2024-08-27", "Super and mortgage review",
               home=710000, bank=10100, savings=17800, etf=51700, super_balance=114700,
               mortgage=440000, loan_rate=5.7, term=25, salary=7800, super_payment=800, living=4000, repayment=2770),
        review("review-2026-12-10", "2026-12-10", "Pre-retirement review",
               home=740000, bank=12400, savings=20000, etf=58300, super_balance=138500,
               mortgage=420000, loan_rate=5, term=23, salary=8500, super_payment=1000, living=4400, repayment=2600),
    ])
    sync_current_position(client)
    return client

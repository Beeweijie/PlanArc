from datetime import date
from decimal import Decimal
from typing import Annotated, Literal
from uuid import uuid4

from pydantic import BaseModel, Field, model_validator


Money = Annotated[Decimal, Field(ge=0, le=10**14)]
Rate = Annotated[Decimal, Field(gt=-100, le=100, decimal_places=4)]
Percent = Annotated[Decimal, Field(ge=0, le=100)]


class TaxInputs(BaseModel):
    fy_start: int | None = Field(default=None, ge=1900, le=9998)
    residency: Literal["Pending", "Full-year resident", "Other or part-year"] = "Pending"
    medicare: Literal["Pending", "Full 2%", "Exempt", "Reviewed amount"] = "Pending"
    medicare_amount: Money | None = None
    reviewed: bool = False
    eligible_franking: bool | None = None
    net_capital_gain: Money | None = None
    additional_income: Money | None = None
    additional_cash: Money | None = None
    additional_deductions: Money | None = None
    nonrefundable_offsets: Money | None = None
    refundable_offsets: Money | None = None
    other_levies: Money | None = None
    payg_instalments: Money | None = None
    assessed_liability: Decimal | None = Field(default=None, ge=-(10**14), le=10**14)
    assessment_fy: int | None = Field(default=None, ge=1900, le=9998)
    assessment_date: date | None = None
    payment_date: date | None = None
    evidence: str = Field(default="", max_length=1000)


class RetirementIncome(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    kind: Literal["Employment", "Net rent", "Investment income", "Government payment", "Other"]
    annual_net: Money
    record_id: str | None = None
    from_year: int = Field(default=1, ge=1, le=100)
    to_year: int | None = Field(default=None, ge=1, le=100)
    indexed: bool = True

    @model_validator(mode="after")
    def validate_period(self):
        if self.to_year is not None and self.to_year < self.from_year:
            raise ValueError("Income must end on or after its first year.")
        return self


class SpendingGoal(BaseModel):
    id: str = Field(default_factory=lambda: uuid4().hex, min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=100, pattern=r"\S")
    annual_amount: Money
    start_year: int = Field(ge=1, le=100)
    duration: int = Field(ge=1, le=100)

    def active(self, year):
        return self.start_year <= year < self.start_year + self.duration


class FundingAccount(BaseModel):
    record_id: str = Field(min_length=1, max_length=150)
    at_retirement: Money | None = None
    access_date: date | None = None
    minimum_draw_pct: Percent | None = None


class RetirementInputs(BaseModel):
    date_of_birth: date | None = None
    retirement_age: int | None = Field(default=None, ge=0, le=120)
    retirement_date: date | None = None
    years: int | None = Field(default=None, ge=1, le=100)
    annual_target: Money | None = None
    annual_super_draw: Money | None = None
    inflation_pct: Rate | None = None
    net_return_pct: Rate | None = None
    one_off: Money | None = None
    goals: list[SpendingGoal] = Field(default_factory=list, max_length=50)
    terminal_target: Money | None = None
    cash_reserve: Money | None = None
    household: str = Field(default="", max_length=160)
    housing: str = Field(default="", max_length=160)
    residence: str = Field(default="", max_length=160)
    pension_status: Literal["Pending", "No payment assumed", "Verified payment", "Scenario assumption"] = "Pending"
    pension_assessed_on: date | None = None
    single_homeowner_check: bool = False
    assessable_assets: Money | None = None
    assessable_income: Money | None = None
    evidence: str = Field(default="", max_length=1000)
    income_reviewed: bool = False
    funding_reviewed: bool = False
    income_sources: list[RetirementIncome] = Field(default_factory=list, max_length=120)
    funding_accounts: list[FundingAccount] = Field(default_factory=list, max_length=120)

    @model_validator(mode="after")
    def unique_funding(self):
        ids = [item.record_id for item in self.funding_accounts]
        if len(ids) != len(set(ids)):
            raise ValueError("Each funding account can appear once in the withdrawal order.")
        return self


class PlanningInputs(BaseModel):
    tax: TaxInputs = Field(default_factory=TaxInputs)
    retirement: RetirementInputs = Field(default_factory=RetirementInputs)

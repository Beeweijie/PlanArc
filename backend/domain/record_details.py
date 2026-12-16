"""Optional evidence, ownership and contract inputs shared by Actual and Plan."""

from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


Money = Annotated[Decimal, Field(ge=0, le=10**15)]
Percent = Annotated[Decimal, Field(ge=0, le=100)]
ReturnPercent = Annotated[Decimal, Field(ge=-100, le=1000)]
Text = Annotated[str, Field(max_length=4000)]
Reference = Annotated[str, Field(min_length=1, max_length=200)]
Frequency = Literal["Weekly", "Fortnightly", "Monthly", "Quarterly", "Half-yearly", "Annually", "Once", "Custom"]
Evidence = Literal["Statement", "Estimate", "Assumption", "Pending"]


class CostLot(BaseModel):
    acquired: date | None = None
    units: Money | None = None
    cost: Money | None = None
    fees: Money | None = None
    evidence: Text | None = None


class LoanUse(BaseModel):
    purpose: Text | None = None
    private_pct: Percent | None = None
    amount: Money | None = None
    evidence: Text | None = None


class PropertyPeriod(BaseModel):
    use: Literal["Owner occupied", "Rented", "Vacant", "Private use"] | None = None
    start: date | None = None
    end: date | None = None

    @model_validator(mode="after")
    def check_order(self):
        if self.start and self.end and self.end < self.start:
            raise ValueError("The property use period must end on or after its start date.")
        return self


class SuperReview(BaseModel):
    """A dated research note. It never changes existing account valuation or charges."""
    model_config = ConfigDict(extra="forbid")
    fund: Reference
    product: Reference
    option: Reference
    version: date
    amount: Money
    cash_pct: Percent
    draw: Money
    order: Literal["Cash first", "Proportional"]
    risk_limit: int = Field(ge=1, le=7)
    horizon: int = Field(ge=1, le=80)
    rate: Percent
    cost: Money
    cash_year_five: Money
    closing: Money
    reason: str = Field(min_length=1,max_length=1200,pattern=r"\S")


class RecordDetails(BaseModel):
    model_config = ConfigDict(extra="forbid")

    def get(self, name, default=None):
        value = getattr(self, name, None)
        return default if value is None else value

    ownership_type: Literal["Sole", "Joint", "Other"] | None = None
    ownership_basis: Literal["Whole asset", "Personal amount"] | None = None
    ownership_pct: Percent | None = None
    holder: Text | None = None
    joint_liability: Text | None = None
    currency: Annotated[str, Field(pattern=r"^[A-Z]{3}$")] | None = None
    fx_rate: Annotated[Decimal, Field(gt=0, le=10**9)] | None = None
    fx_date: date | None = None
    evidence_status: Evidence | None = None
    evidence_reference: Text | None = None
    verified_on: date | None = None
    assumption_source: Text | None = None
    payment_account_id: Reference | None = None
    linked_asset_id: Reference | None = None
    super_account_id: Reference | None = None
    credit_card_id: Reference | None = None
    start_date: date | None = None
    end_date: date | None = None
    first_payment_date: date | None = None
    custom_dates: list[date] = Field(default_factory=list, max_length=2000)
    settled_dates: list[date] = Field(default_factory=list, max_length=2000)
    growth_rate: ReturnPercent | None = None
    available_balance: Money | None = None
    rate_type: Literal["Fixed", "Variable"] | None = None
    rate_basis: Literal["Nominal", "Effective"] | None = None
    interest_basis: Literal["Daily", "Periodic"] | None = None
    interest_frequency: Literal["Weekly", "Fortnightly", "Monthly", "Quarterly", "Half-yearly", "Annually", "At maturity"] | None = None
    day_count: Literal[360, 365, 366] | None = None
    rate_conditions: Text | None = None
    accrued_interest: Money | None = None
    annual_fee: Money | None = None
    offset_pct: Percent | None = None
    offset_start_date: date | None = None
    maturity_action: Literal["Pay to bank", "Renew principal", "Renew principal and interest"] | None = None
    renewal_rate: Percent | None = None
    renewal_months: Annotated[int, Field(ge=1, le=600)] | None = None
    early_withdrawal_terms: Text | None = None
    payment_amount: Money | None = None
    payment_frequency: Frequency | None = None
    fee_per_payment: Money | None = None
    unpaid_fees: Money | None = None
    interest_only_end: date | None = None
    post_io_rate: Percent | None = None
    rate_change_date: date | None = None
    revised_rate: Percent | None = None
    credit_limit: Money | None = None
    redraw_available: Money | None = None
    interest_free_terms: Text | None = None
    loan_uses: list[LoanUse] = Field(default_factory=list, max_length=200)
    address: Text | None = None
    acquired_date: date | None = None
    rent_amount: Money | None = None
    rent_frequency: Frequency | None = None
    operating_cost_amount: Money | None = None
    property_periods: list[PropertyPeriod] = Field(default_factory=list, max_length=200)
    cost_base: Money | None = None
    capital_improvements: Money | None = None
    capital_works_adjustments: Money | None = None
    contract_date: date | None = None
    sale_date: date | None = None
    sale_price: Money | None = None
    selling_costs: Money | None = None
    residual_value: Money | None = None
    liquidity_terms: Text | None = None
    symbol: Text | None = None
    holding_account: Text | None = None
    investment_account_id: Reference | None = None
    valuation_method: Literal["Statement total", "Holdings total"] | None = None
    cost_lots: list[CostLot] = Field(default_factory=list, max_length=2000)
    return_basis: Literal["Price growth plus distributions", "Total return"] | None = None
    distribution_amount: Money | None = None
    distribution_date: date | None = None
    distribution_mode: Literal["Cash", "Reinvest"] | None = None
    face_value: Money | None = None
    coupon_rate: Percent | None = None
    price_basis: Literal["Clean", "Dirty"] | None = None
    fund_name: Text | None = None
    super_review: SuperReview | None = None
    product_reference: Text | None = None
    product_terms_date: date | None = None
    investment_option: Text | None = None
    return_tax_basis: Literal["Gross", "Net"] | None = None
    fund_earnings_tax_rate: Percent | None = None
    fees_in_return: bool | None = None
    covered_fees: Text | None = None
    annual_insurance: Money | None = None
    personal_contribution: Money | None = None
    employer_contribution: Money | None = None
    personal_contribution_deduction: Money | None = None
    deduction_acknowledged: bool | None = None
    contribution_received_date: date | None = None
    fund_tax_rate: Percent | None = None
    pension_access_date: date | None = None
    release_evidence: Text | None = None
    pension_transfer_amount: Money | None = None
    pension_start_date: date | None = None
    retirement_account_id: Reference | None = None
    available_transfer_room: Money | None = None
    transfer_balance_cap: Money | None = None
    minimum_drawdown: Money | None = None
    drawdown_amount: Money | None = None
    drawdown_frequency: Frequency | None = None
    amount_basis: Literal["Gross", "Net"] | None = None
    gross_amount: Money | None = None
    net_amount: Money | None = None
    tax_withheld: Money | None = None
    salary_sacrifice: Money | None = None
    employer_super_applies: bool | None = None
    employer_super: Money | None = None
    other_deductions: Money | None = None
    business_expenses: Money | None = None
    personal_drawings: Money | None = None
    payg_instalment: Money | None = None
    tax_treatment: Literal["Taxable", "Exempt", "Pending"] | None = None
    franking_credit: Money | None = None
    taxable_component: Money | None = None
    tax_date: date | None = None
    deductible_amount: Money | None = None
    deduction_confirmed: bool | None = None
    tax_reference: Text | None = None

    @model_validator(mode="after")
    def check_employer_super(self):
        if self.employer_super is not None:
            if self.employer_super_applies is None:
                self.employer_super_applies = self.employer_super > 0
            elif not self.employer_super_applies and self.employer_super > 0:
                raise ValueError("A positive employer contribution requires employer super to be Yes.")
        return self

    @model_validator(mode="after")
    def check_dates(self):
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("End date must be on or after start date.")
        if len(self.custom_dates) != len(set(self.custom_dates)):
            raise ValueError("Enter each custom payment date once.")
        return self

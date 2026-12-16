from datetime import date
from decimal import Decimal
from typing import Literal
from uuid import uuid4
from pydantic import AwareDatetime, BaseModel, Field, field_validator, model_validator
from .record_details import RecordDetails
from .planning_models import PlanningInputs, SpendingGoal, Rate
from .client_names import display_name, split_name
from .meeting_analysis import SavedInsights, transcript_key


def key():
    return uuid4().hex


class Record(BaseModel):
    id: str = Field(default_factory=key)
    name: str = Field(min_length=1, max_length=120)
    kind: Literal["Property", "Cash", "Investments", "Super", "Loan", "Income", "Expense", "Other asset"]
    subtype: str = ""
    amount: Decimal | None = Field(default=None, ge=-(10**12), le=10**12)
    reserved: Decimal | None = Field(default=Decimal(0), ge=0)
    rate: Decimal | None = Field(default=None, ge=0, le=100)
    years: int | None = Field(default=None, ge=1, le=60)
    frequency: Literal["Monthly", "Weekly", "Fortnightly", "Quarterly", "Half-yearly", "Annually", "Once", "Custom"] = "Monthly"
    as_of: date = Field(default_factory=date.today)
    source: str = "Client statement"
    notes: str = ""
    units: Decimal | None = Field(default=None, ge=0)
    price: Decimal | None = Field(default=None, ge=0)
    maturity: date | None = None
    related: str | None = None
    details: RecordDetails = Field(default_factory=RecordDetails)

    @property
    def is_investment_account(self):
        return self.kind == "Investments" and self.subtype == "Investment account"

    @model_validator(mode="after")
    def check_reserved(self):
        if self.is_investment_account:
            if self.units is not None or self.price is not None:
                raise ValueError("Enter the statement total on the account and enter units on its holdings.")
            if self.details.valuation_method == "Holdings total" and self.amount is not None:
                raise ValueError("An account valued from holdings must leave the statement total blank.")
        if self.amount is not None and self.amount < 0 and (self.kind != "Cash" or "term" in self.subtype.lower()
                                                            or self.subtype in ("Cash on hand", "Brokerage cash")):
            raise ValueError("Only an at-call cash account can carry a negative balance.")
        if self.amount is not None and self.reserved is not None and self.reserved > max(0, self.amount):
            raise ValueError("The reserve cannot exceed the account balance.")
        if self.kind == "Investments" and self.units is not None and self.price is not None:
            if self.units * self.price > 10**12:
                raise ValueError("The holding value exceeds the supported amount.")
            self.amount = (self.units * self.price).quantize(Decimal(".01"))
        return self


class CashMovement(BaseModel):
    id: str = Field(default_factory=key, min_length=1, max_length=100)
    date: date
    kind: Literal["Transfer", "Loan repayment", "Super withdrawal", "Super rollover", "Investment purchase", "Investment sale", "Card purchase", "Card repayment", "Income", "Expense"]
    source_id: str | None = None
    target_id: str | None = None
    flow_record_id: str | None = None
    amount: Decimal = Field(gt=0, le=10**12, decimal_places=2)
    book_value: Decimal | None = Field(default=None, gt=0, le=10**12, decimal_places=2)
    fee: Decimal = Field(default=Decimal(0), ge=0, le=10**12, decimal_places=2)
    source_fx_rate: Decimal | None = Field(default=None, gt=0)
    target_fx_rate: Decimal | None = Field(default=None, gt=0)
    tax_treatment: Literal["Non-taxable", "Assessable income", "Deductible expense", "Unreviewed"] = "Unreviewed"
    note: str = Field(default="", max_length=1000)


class MeetingBasis(BaseModel):
    summary: str = Field(max_length=1800)
    follow_up: str = Field(max_length=1100)
    quotes: list[str] = Field(max_length=24)
    revision: int


class Scenario(BaseModel):
    id: str = Field(default_factory=key)
    name: str = Field(min_length=1,max_length=90)
    kind: Literal["Actual", "Plan"] = "Plan"
    as_of: date | None = None
    records: list[Record] = Field(default_factory=list)
    events: list[CashMovement] = Field(default_factory=list)
    confirmed_empty_groups: list[str] = Field(default_factory=list)
    planning: PlanningInputs = Field(default_factory=PlanningInputs)
    copied_from: str | None = None
    copied_version: int | None = Field(default=None, ge=1)
    root_actual_id: str | None = None
    root_actual_version: int | None = Field(default=None, ge=1)
    created_at: AwareDatetime | None = None
    generation_method: Literal["manual", "meeting", "variation", "ai", "prompt"] | None = None
    meeting_id: str | None = None
    meeting_basis: MeetingBasis | None = None
    mortgage: Decimal = Field(default=Decimal(0),ge=0,le=10**8)
    invest: Decimal = Field(default=Decimal(0),ge=0,le=10**8)
    years: int = Field(ge=1,le=30,default=1)
    loan_id: str | None = None
    return_rate: Decimal | None = Field(default=None, gt=-100, le=100)
    version: int = 1

    @model_validator(mode="after")
    def unique_records(self):
        if len({record.id for record in self.records}) != len(self.records):
            raise ValueError("Record identifiers must be unique within a financial file.")
        if len({e.id for e in self.events}) != len(self.events):
            raise ValueError("Each movement must have its own identifier.")
        by_id = {r.id: r for r in self.records}
        ids = by_id.keys()
        accounts = {r.id for r in self.records if r.is_investment_account}
        for record in self.records:
            account = record.details.investment_account_id
            holding = record.kind == "Investments" and not record.is_investment_account
            broker_cash = record.kind == "Cash" and record.subtype == "Brokerage cash"
            if account and (account not in accounts or not (holding or broker_cash)):
                raise ValueError("Link a holding or brokerage cash balance to an investment account in this file.")
        for event in self.events:
            if event.flow_record_id:
                flow = by_id.get(event.flow_record_id)
                if event.kind not in ("Income", "Expense") or not flow or flow.kind != event.kind:
                    raise ValueError("Choose a matching income or expense record in this file.")
        links = [ref for r in self.records for ref in (
            r.details.payment_account_id, r.details.credit_card_id,
            r.details.super_account_id, r.details.retirement_account_id, r.details.linked_asset_id) if ref]
        if any(ref not in ids for ref in links):
            raise ValueError("Choose related accounts and assets from this financial file.")
        if any(ref not in ids for e in self.events for ref in (e.source_id, e.target_id) if ref is not None):
            raise ValueError("A movement can only use accounts in this file.")
        return self


class SpeechTurn(BaseModel):
    speaker: str = Field(min_length=1, max_length=80)
    role: Literal["Unassigned", "Adviser", "Client", "Other"] = "Unassigned"
    start: float | None = Field(default=None, ge=0, le=86400)
    end: float | None = Field(default=None, ge=0, le=86400)
    text: str = Field(min_length=1, max_length=8000, pattern=r"\S")

    @model_validator(mode="after")
    def chronological(self):
        if self.start is not None and self.end is not None and self.end < self.start:
            raise ValueError("A segment cannot end before it starts.")
        return self


class Note(BaseModel):
    id: str = Field(default_factory=key)
    title: str = Field(min_length=1,max_length=160)
    day: date
    body: str = ""
    client_question: str = Field(default="", max_length=1200)
    retirement_age: int | None = Field(default=None, ge=0, le=120)
    follow_up: str = Field(default="", max_length=1200)
    goals: list[SpendingGoal] = Field(default_factory=list, max_length=50)
    transcript: list[SpeechTurn] = Field(default_factory=list, max_length=4000)
    transcript_source: str = Field(default="", max_length=90)
    analysis_summary: str = Field(default="", max_length=6000)
    insights: SavedInsights | None = None
    transcript_audio: str = Field(default="", max_length=80)
    sample: bool = False
    filename: str = ""
    audio_id: str = ""
    speakers: list[str] = Field(default_factory=lambda:["Adviser","Client"])


    @model_validator(mode="after")
    def recording_matches(self):
        if self.transcript_audio and self.transcript_audio != self.audio_id:
            raise ValueError("The recording changed. Transcribe it again.")
        if sum(len(t.text) for t in self.transcript) > 250000:
            raise ValueError("Shorten this transcript to 250,000 characters.")
        if self.insights:
            if self.insights.transcript_key != transcript_key(self.transcript):
                raise ValueError("The transcript changed. Review the analysis again.")
            self.insights.check_sources(self.transcript)
        return self


class History(BaseModel):
    date: date
    worth: Decimal


class Choice(BaseModel):
    name: str
    plan: Scenario
    date: date
    result: dict
    rationale: str = ""
    file_revision: int
    compared_file: Scenario | None = None
    kept_current: bool = False
    compared_result: dict | None = None
    comparison_inflation_pct: Rate | None = None
    client_question: str = ""


class ClientAddress(BaseModel):
    unit: str = Field(default="", max_length=40)
    street: str = Field(default="", max_length=180)
    suburb: str = Field(default="", max_length=100)
    state: str = Field(default="", max_length=80)
    postcode: str = Field(default="", max_length=20)
    country: str = Field(default="", max_length=100)

    @field_validator("*", mode="before")
    @classmethod
    def trim_address(cls, value):
        return value.strip() if isinstance(value, str) else value


class ClientContact(BaseModel):
    name: str = Field(default="", max_length=220)
    first_name: str = Field(default="", max_length=90)
    last_name: str = Field(default="", max_length=90)
    title: str = Field(default="", max_length=40)
    preferred_name: str = Field(default="", max_length=90)
    date_of_birth: date | None = None
    gender: str = Field(default="", max_length=80)
    relationship_status: Literal["", "Single", "Married", "De facto", "Separated", "Divorced", "Widowed"] = ""
    nationality: str = Field(default="", max_length=100)
    country_of_residence: str = Field(default="", max_length=100)
    preferred_language: str = Field(default="", max_length=80)
    phone: str = Field(default="", max_length=48)
    alternative_phone: str = Field(default="", max_length=48)
    email: str = Field(default="", max_length=254)
    preferred_contact_method: Literal["", "Email", "Phone", "SMS"] = ""
    preferred_contact_time: Literal["", "Morning", "Afternoon", "Evening"] = ""
    preferred_meeting_method: Literal["", "In person", "Online", "Phone"] = ""
    residential_address: ClientAddress = Field(default_factory=ClientAddress)
    postal_address: ClientAddress | None = None  # None follows the residential address.
    employment_status: Literal["", "Full-time", "Part-time", "Casual", "Self-employed", "Retired",
                               "Not employed", "Student", "Other"] = ""
    occupation: str = Field(default="", max_length=120)
    employer: str = Field(default="", max_length=160)
    expected_retirement_age: int | None = Field(default=None, ge=0, le=120, strict=True)
    dependants: int | None = Field(default=None, ge=0, le=999, strict=True)
    client_status: Literal["", "Prospect", "Active", "Inactive", "Archived"] = ""
    client_since: date | None = None
    referral_source: str = Field(default="", max_length=120)
    assigned_adviser: str = Field(default="", max_length=120)
    next_review_date: date | None = None
    internal_notes: str = Field(default="", max_length=4000)

    @field_validator("name", "first_name", "last_name", "title", "preferred_name", "gender", "nationality", "country_of_residence",
                     "preferred_language", "phone", "alternative_phone", "email", "occupation", "employer",
                     "referral_source", "assigned_adviser", "internal_notes", mode="before")
    @classmethod
    def trim_contact(cls, value):
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def resolve_name(self):
        if {"first_name", "last_name"}.isdisjoint(self.model_fields_set):
            # Older documents and clients of the original API send a single name.
            if not self.name or len(self.name) > 90:
                raise ValueError("Enter a client name of up to 90 characters.")
            self.first_name, self.last_name = split_name(self.name)
        elif not self.first_name:
            raise ValueError("Enter a first name.")
        else:
            self.name = display_name(self.first_name, self.last_name, self.name)
        return self

    @field_validator("email")
    @classmethod
    def check_email(cls, value):
        if value and (value.count("@") != 1 or any(ch.isspace() for ch in value) or
                      not all(value.split("@"))):
            raise ValueError("Enter a valid email address.")
        return value

    @field_validator("phone", "alternative_phone")
    @classmethod
    def check_phone(cls, value):
        if value and not any(ch.isdigit() for ch in value):
            raise ValueError("Enter a phone number with digits.")
        return value

    @field_validator("date_of_birth")
    @classmethod
    def check_birth_date(cls, value):
        if value and value > date.today():
            raise ValueError("Date of birth cannot be in the future.")
        return value


class CaseStep(BaseModel):
    text: str = Field(min_length=1, max_length=400, pattern=r"\S")
    done: bool = False


class CaseDetails(BaseModel):
    title: str = Field(min_length=1, max_length=120, pattern=r"\S")
    objective: str = Field(default="", max_length=1200)
    adviser: str = Field(default="", max_length=120)
    status: Literal["In progress", "Awaiting decision", "Completed"] = "In progress"

    @field_validator("title", "objective", "adviser", mode="before")
    @classmethod
    def trim_text(cls, value):
        return value.strip() if isinstance(value, str) else value


class AdviceCase(CaseDetails):
    id: str = Field(default_factory=key)
    created_at: AwareDatetime | None = None  # Older cases have no recorded creation time.
    updated_at: AwareDatetime | None = None
    next_steps: list[CaseStep] = Field(default_factory=list, max_length=100)
    completed_follow_ups: list[str] = Field(default_factory=list)
    adviser_notes: str = Field(default="", max_length=12000)
    recommendation: str = Field(default="", max_length=4000)
    file_ids: list[str] = Field(default_factory=list)
    meeting_ids: list[str] = Field(default_factory=list)


class Client(ClientContact):
    id: str = Field(default_factory=key)
    revision: int = 1
    file_schema_version: Literal[1] = 1
    records: list[Record] = Field(default_factory=list)
    plans: list[Scenario] = Field(default_factory=list)
    meetings: list[Note] = Field(default_factory=list)
    history: list[History] = Field(default_factory=list)
    choices: list[Choice] = Field(default_factory=list)
    cases: list[AdviceCase] = Field(default_factory=list)

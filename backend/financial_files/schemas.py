from datetime import date
from typing import Literal

from pydantic import BaseModel, Field
from backend.domain.planning_models import Money, Rate


class NewFile(BaseModel):
    id: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=90)
    kind: Literal["Actual", "Plan"]
    as_of: date
    source_id: str | None = None
    source_version: int | None = None
    meeting_id: str | None = None
    annual_target: Money | None = None
    annual_super_draw: Money | None = None


class BaselineUpdate(BaseModel):
    version: int = Field(ge=1)
    source_id: str
    source_version: int = Field(ge=1)
    accept: list[str]


class SelectPlan(BaseModel):
    plan_id: str
    compared_id: str | None = None
    keep_current: bool = False
    destination_case_id: str | None = None
    comparison_inflation_pct: Rate | None = None
    revision: int
    rationale: str = Field(default="", max_length=4000)

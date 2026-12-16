"""Cited meeting notes. No balances, file IDs or instructions to write to a financial file."""
from hashlib import sha256
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, model_validator


Turn = Annotated[int, Field(ge=1, le=4000)]
Sources = Annotated[list[Turn], Field(max_length=8)]


class StrictAnalysis(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Point(StrictAnalysis):
    text: str = Field(min_length=1, max_length=600)
    turn: Turn


class ExtraSpending(StrictAnalysis):
    name: str = Field(min_length=1, max_length=100)
    amount: float = Field(gt=0, le=1e12)
    start: int = Field(ge=1, le=100)
    years: int = Field(ge=1, le=100)

    @model_validator(mode="after")
    def in_range(self):
        if self.start + self.years > 101:
            raise ValueError("Spending must finish by year 100.")
        return self


class Alternative(Point):
    spending: ExtraSpending | None


class Insights(StrictAnalysis):
    summary_turns: Sources
    objectives: list[Point] = Field(max_length=20)
    updates: list[Point] = Field(max_length=30)
    scenarios: list[Alternative] = Field(max_length=20)
    follow_up_turns: Sources
    checks: list[Point] = Field(max_length=20)

    def check_sources(self, turns):
        def require(n, roles):
            if n > len(turns) or turns[n-1].role not in roles:
                raise ValueError("Check the cited transcript turns and their roles.")

        for n in self.summary_turns + self.follow_up_turns + [p.turn for p in self.checks]:
            require(n, ("Adviser", "Client"))
        for point in self.objectives + self.updates + self.scenarios:
            require(point.turn, ("Client",))


class GeneratedInsights(Insights):
    summary: str = Field(min_length=1, max_length=6000)
    follow_up: str = Field(max_length=1200)

    @model_validator(mode="after")
    def cited(self):
        if not self.summary_turns or (self.follow_up and not self.follow_up_turns):
            raise ValueError("The analysis needs citations.")
        return self


class ReviewedAlternative(Alternative):
    adviser_adjusted: bool = False


class SavedInsights(Insights):
    scenarios: list[ReviewedAlternative] = Field(max_length=20)
    transcript_key: str = Field(pattern="^[0-9a-f]{64}$")


def transcript_key(turns):
    return sha256("\n".join(t.model_dump_json() for t in turns).encode()).hexdigest()

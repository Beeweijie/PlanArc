"""Build the fictional review from the same inputs and projections as the adviser app."""
from datetime import date, datetime, timezone
from decimal import Decimal

from fastapi.encoders import jsonable_encoder

from backend.domain.meeting_analysis import SavedInsights, transcript_key
from backend.domain.models import AdviceCase, Choice, Client, MeetingBasis, Note, SpeechTurn
from backend.domain.planning_models import SpendingGoal
from backend.financial_files.service import pin_source
from backend.planning.reports import evaluate
from backend.samples.retirement import retirement_outlook_example

ADVISER = "Emma Brooks"


def review(mid, title, day, question, objective, options, follow_up, goal, start, years):
    lines = [
        ("Adviser", "What would you like to compare today?"),
        ("Client", objective),
        ("Adviser", "Which amounts should I model separately?"),
        ("Client", options[0][0]),
        ("Client", options[1][0]),
        ("Adviser", follow_up),
    ]
    turns = [SpeechTurn(speaker="Jamie" if role == "Client" else "Emma", role=role, text=text)
             for role, text in lines]
    insights = SavedInsights(
        summary_turns=[2, 4, 5], follow_up_turns=[6], transcript_key=transcript_key(turns),
        objectives=[dict(text=objective, turn=2)], updates=[], checks=[],
        scenarios=[dict(text=text, turn=i, spending=dict(name=goal, amount=amount, start=start, years=years))
                   for i, (text, amount) in enumerate(options, 4)])
    return Note(id=mid, title=title, day=day, client_question=question, retirement_age=65,
                transcript=turns, transcript_source="Fictional example", insights=insights,
                analysis_summary=goal + " · " + " ".join(text for text, _ in options),
                body="Use the 10 December Actual. Keep the home and bank accounts outside the drawdown model.",
                follow_up=follow_up)


def variant(source, meeting, option, fid, name):
    item = meeting.insights.scenarios[option]
    extra = item.spending
    plan = source.model_copy(deep=True, update=dict(
        id=fid, kind="Plan", name=name, meeting_id=meeting.id,
        generation_method="variation" if source.kind == "Plan" else "meeting",
        created_at=datetime.combine(meeting.day, datetime.min.time(), tzinfo=timezone.utc),
        meeting_basis=MeetingBasis(summary=meeting.analysis_summary, follow_up=meeting.follow_up,
                                   quotes=[item.text], revision=1)))
    pin_source(plan, source)
    plan.planning.retirement.goals = [SpendingGoal(
        id=meeting.id + "-goal", name=extra.name, annual_amount=extra.amount,
        start_year=extra.start, duration=extra.years)]
    return plan


def jamie():
    client = retirement_outlook_example()
    actual = client.plans[0]
    travel = review(
        "retirement-travel-review", "Travel in the first five years", date(2026, 12, 10),
        "If I retire at 65, how much sooner would my money run short with the larger travel budget?",
        "I want to retire at 65 and keep my usual $40,500 annual budget after the trips end.",
        [("I’d like an extra $6,000 a year for travel in the first five years.", 6000),
         ("Could we also try $10,000 a year for those same five years?", 10000)],
        "Compare the first shortfall and check that both budgets return to $40,500 in year six.",
        "Retirement travel", 1, 5)
    car = review(
        "car-review", "Replacing the car in year two", date(2026, 12, 14),
        "What changes if I spend $28,000 instead of $18,000 on a car in year two?",
        "I want to replace my car once, in the second year of retirement. Leave travel out of this comparison.",
        [("My first option is a one-off $18,000 car purchase in retirement year two.", 18000),
         ("The other car would cost $28,000 in the same year.", 28000)],
        "Check whether a fixed $30,000 annual Super withdrawal changes how the larger purchase is funded.",
        "Car replacement", 2, 1)
    low = variant(actual, travel, 0, "travel-6000", "Travel · $6,000 a year")
    high = variant(actual, travel, 1, "five-year-travel", "Travel · $10,000 a year")
    small = variant(actual, car, 0, "car-18000", "Car · $18,000 once")
    large = variant(actual, car, 1, "car-28000", "Car · $28,000 once")
    fixed = variant(large, car, 1, "car-fixed", "Car · $28,000 with fixed Super draw")
    fixed.planning.retirement.annual_super_draw = Decimal(30000)
    rationale = ("Jamie chose $6,000 a year for five years. It keeps the trips and delays the first "
                 "projected shortfall by one year. Both options still need a later-life funding review.")
    decision = Choice(name=low.name, date=date(2026, 12, 11), plan=low.model_copy(deep=True),
                      compared_file=high.model_copy(deep=True), file_revision=1, rationale=rationale,
                      result=jsonable_encoder(evaluate(low)), compared_result=jsonable_encoder(evaluate(high)),
                      client_question=travel.client_question)
    cases = [
        AdviceCase(id="travel", title="Retirement travel", status="Completed", adviser=ADVISER,
                   objective=travel.client_question, created_at=low.created_at,
                   file_ids=[actual.id, low.id, high.id], meeting_ids=[travel.id],
                   completed_follow_ups=[travel.id], recommendation=rationale),
        AdviceCase(id="car", title="Car replacement", status="Awaiting decision", adviser=ADVISER,
                   objective=car.client_question, created_at=small.created_at,
                   file_ids=[actual.id, small.id, large.id, fixed.id], meeting_ids=[car.id]),
    ]
    client = client.model_copy(update=dict(
        name="Jamie Parker", first_name="Jamie", last_name="Parker", date_of_birth=date(1971, 12, 10),
        country_of_residence="Australia", expected_retirement_age=65, assigned_adviser=ADVISER,
        occupation="Project coordinator", employment_status="Full-time", client_status="Active",
        next_review_date=date(2027, 6, 10), email="jamie.parker@example.com", preferred_contact_method="Email",
        plans=[actual, low, high, small, large, fixed], meetings=[car, travel], cases=cases, choices=[decision]))
    return Client.model_validate_json(client.model_dump_json())

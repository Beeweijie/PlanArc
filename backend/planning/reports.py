from backend.domain.models import Record, Scenario
from .finance import ZERO, cents, linked_loan, number, personal_amount, position, totals
from .timeline import project
from .retirement import retirement_report
from .tax import FiscalYear


def preview(plan: Scenario, records: list[Record], *, include_trend=False):
    projection = project(plan, records)
    position = totals(records, plan.as_of, plan.confirmed_empty_groups)
    result = dict(extra=projection["extra"], invested=projection["invested"],
                  investment_value=projection["contribution_value"], interest_saved=None, missing="",
                  ending_position=projection["points"][-1] if projection["points"] else None,
                  projection_notes=projection["missing"],
                  unallocated=(position["surplus"] - (projection["extra"] + projection["invested"]) /
                               (12 * plan.years)) if position["cash_flow_ready"] and projection["extra"] is not None else None)
    loan = linked_loan(plan, records)
    if include_trend and plan.kind == "Plan":
        result["trend"] = [{key: point[key] for key in ("date", "worth", "cash", "debt", "super")}
                           for point in projection["points"]]
    if not loan:
        if plan.mortgage:
            result["missing"] = "Choose a loan to estimate interest savings."
        else:
            result["interest_saved"] = ZERO
        return result
    fields = [label for label, val in (("balance", personal_amount(loan)), ("interest rate", loan.rate)) if val is None]
    if (loan.subtype == "Principal and interest" and loan.years is None and
            number(loan, "payment_amount") is None and
            not any(r.kind == "Expense" and r.related == loan.id for r in records)):
        fields.append("remaining term or contractual repayment")
    if fields or not projection["points"]:
        result["missing"] = "Add the current " + " and ".join(fields or ["file date"]) + " to estimate interest savings."
        return result
    base = project(plan.model_copy(update={"mortgage": ZERO}), records) if plan.mortgage else projection
    if loan.id in base["interest"] and loan.id in projection["interest"]:
        result["interest_saved"] = cents(base["interest"][loan.id] - projection["interest"][loan.id])
    return result


def planning_summary(file):
    fy = file.planning.tax.fy_start
    if fy is None and file.as_of:
        fy = file.as_of.year - int(file.as_of.month < 7)
    tax = FiscalYear(file, fy).report() if fy and 1 <= fy <= 9998 else {"financial_year": None, "issues": ["Set a financial year."], "rows": []}
    return {"tax": tax, "retirement": retirement_report(file)}


def evaluate(file: Scenario, *, include_trend=False):
    return {
        **preview(file, file.records, include_trend=include_trend),
        "position": position(file),
        "planning": planning_summary(file),
    }

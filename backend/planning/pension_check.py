"""Dated cross-check for the standard single Australian homeowner example."""
from datetime import date
from decimal import Decimal as D

from .finance import ZERO, cents, investment_positions
from .schedule import add_months, occurrences


def single_homeowner_check(file):
    settings = file.planning.retirement
    if not settings.single_homeowner_check:
        return None
    check = {"rules_date": "2026-09-20", "issues": []}
    issues = check["issues"]
    # This historical worksheet has one documented household profile.
    if settings.household.strip().casefold() not in {"single", "single; no dependants"}:
        issues.append("Confirm the single household profile for this worksheet.")
    if settings.housing.strip().casefold() not in {"owner-occupied principal home", "owner occupied principal home"}:
        issues.append("Confirm the principal-home arrangement for this worksheet.")
    if settings.residence.strip().casefold() not in {
        "lifelong australian resident, living in australia", "australian resident, living in australia"
    }:
        issues.append("Confirm the Australian resident profile for this worksheet.")
    if not settings.pension_assessed_on or not file.as_of or not date.fromisoformat(check["rules_date"]) <= settings.pension_assessed_on <= file.as_of:
        issues.append("Review the assessment date against this worksheet’s rate date and the Actual or Plan date.")
    if not settings.date_of_birth or not file.as_of or add_months(settings.date_of_birth, 67*12) > file.as_of:
        issues.append("This worksheet requires a confirmed age of at least 67 at the file date.")
    values, accounts = investment_positions(file.records)
    exempt_homes = {r.id for r in file.records if r.kind == "Property" and r.subtype == "Owner occupied"}
    financial = possessions = ZERO
    homes = 0
    for r in file.records:
        other_income = r.kind == "Income" and r.subtype in ("Employment", "Self-employment", "Defined benefit", "Rent", "Other income")
        if other_income and r.amount != 0 and file.as_of:
            d = r.details
            horizon = add_months(file.as_of, 12)
            end = min(d.end_date or horizon, horizon)
            dates = occurrences(file.as_of, end, r.frequency, d.first_payment_date or d.start_date or r.as_of, d.custom_dates)
            if any(day >= (d.start_date or file.as_of) for day in dates):
                issues.append(f"{r.name}: review additional income outside this worksheet.")
        asset = r.details.linked_asset_id or r.related
        if r.kind == "Loan" and r.amount and asset and asset not in exempt_homes:
            issues.append(f"{r.name}: assess the deduction against its linked asset.")
        if r.kind in ("Income", "Expense", "Loan"):
            continue
        if r.kind == "Property" and r.subtype == "Owner occupied":
            homes += 1
            continue
        if r.is_investment_account and accounts[r.id]["status"] not in ("Holdings valued", "Reconciled"):
            issues.append(f"{r.name}: reconcile the account and its holdings.")
        value = values[r.id]
        if value is None or value < 0:
            issues.append(f"{r.name}: review its assessable value.")
        elif r.kind in ("Cash", "Investments") or (r.kind == "Super" and r.subtype in ("Account-based pension", "Accumulation")):
            financial += value
        elif r.kind == "Other asset" and r.subtype in ("Vehicle", "Valuables"):
            possessions += value
        else:
            issues.append(f"{r.name}: requires an individual means-test assessment.")
    if homes != 1:
        issues.append("This worksheet requires one exempt principal residence.")
    if issues:
        return check
    assets = financial + possessions
    deemed = min(financial, D(66800))*D(".0175") + max(ZERO, financial-66800)*D(".0375")
    maximum = D("1237.70")
    asset_test = max(ZERO, maximum - (max(ZERO, assets-333000)//250)*D(".75"))
    income_test = max(ZERO, maximum - max(ZERO, deemed/26-226)*D(".5"))
    check.update(financial_assets=cents(financial), assessable_assets=cents(assets), deemed_income=cents(deemed),
                 asset_test=cents(asset_test), income_test=cents(income_test))
    # Very low rates require separate supplement and cut-off handling.
    if min(asset_test, income_test) < 100:
        issues.append("Near the cut-off, refer for a separate supplement and entitlement assessment.")
        return check
    estimate = cents(min(asset_test, income_test))
    check.update(fortnight=estimate, annual=estimate*26, limiting_test="Assets" if asset_test < income_test else "Income")
    if settings.assessable_assets != cents(assets) or settings.assessable_income != cents(deemed):
        issues.append("The current holdings differ from the saved assessment inputs. Review the income schedule.")
    scheduled = sum((line.annual_net for line in settings.income_sources
                     if line.kind == "Government payment" and line.from_year == 1), ZERO)
    if estimate*26 != scheduled:
        issues.append("The recorded government income differs from this gross estimate. Check withholding and the saved schedule.")
    return check

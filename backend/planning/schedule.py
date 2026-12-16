"""Calendar dates for product settlements and budgets."""
from calendar import monthrange
from datetime import date, timedelta
from decimal import Decimal


PER_YEAR = {"Weekly": 52, "Fortnightly": 26, "Monthly": 12, "Quarterly": 4,
            "Half-yearly": 2, "Annually": 1}
MONTHS = {"Monthly": 1, "Quarterly": 3, "Half-yearly": 6, "Annually": 12}
DAYS = {"Weekly": 7, "Fortnightly": 14}


def as_date(value):
    if isinstance(value, date):
        return value
    try:
        return date.fromisoformat(str(value))
    except ValueError:
        return None


def add_months(anchor, count):
    year_offset, month_index = divmod(anchor.month - 1 + count, 12)
    year = anchor.year + year_offset
    if year > 9999:
        return date.max
    return date(year, month_index + 1, min(anchor.day, monthrange(year, month_index + 1)[1]))


def years_between(start, end):
    """Actual/actual using anniversaries, including leap-year birthdays."""
    years = end.year - start.year
    anniversary = add_months(start, 12 * years)
    if end < anniversary:
        years -= 1
        anniversary = add_months(start, 12 * years)
    if end == anniversary:
        return Decimal(years)
    next_anniversary = add_months(start, 12 * (years + 1))
    return Decimal(years) + Decimal((end - anniversary).days) / (next_anniversary - anniversary).days


def retirement_start(settings):
    if settings.retirement_date is not None:
        return settings.retirement_date
    if settings.date_of_birth and settings.retirement_age is not None:
        return add_months(settings.date_of_birth, settings.retirement_age * 12)
    return None


def forecast_limit(start):
    return add_months(start, 120 * 12) if start else None


def occurrences(start_exclusive, end_inclusive, frequency, anchor, custom_dates=()):
    """Yield actual settlement dates. Calendar schedules keep the original anchor day."""
    if frequency == "Custom":
        dates = {as_date(value) for value in (custom_dates or [])}
        yield from sorted(day for day in dates if day and start_exclusive < day <= end_inclusive)
        return
    if not anchor or end_inclusive <= start_exclusive:
        return
    if frequency == "Once":
        if start_exclusive < anchor <= end_inclusive:
            yield anchor
        return
    if frequency in DAYS:
        step = DAYS[frequency]
        first = max(0, (start_exclusive - anchor).days // step + 1)
        for index in range(first, (end_inclusive - anchor).days // step + 1):
            yield anchor + timedelta(days=index * step)
    if frequency in MONTHS:
        step = MONTHS[frequency]
        distance = (start_exclusive.year - anchor.year) * 12 + start_exclusive.month - anchor.month
        index = max(0, distance // step)
        while True:
            day = add_months(anchor, index * step)
            if day > end_inclusive:
                break
            if day > start_exclusive:
                yield day
            if day == date.max:
                break
            index += 1


def payment_count(record, start, end):
    details = record.details
    first = details.first_payment_date or details.start_date or record.as_of
    window_start = max(start, details.start_date or start)
    window_end = min(end, details.end_date or end)
    if window_start > window_end:
        return 0
    return sum(1 for _ in occurrences(window_start - timedelta(days=1), window_end,
                                       record.frequency, first, details.custom_dates))

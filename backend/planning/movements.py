"""One event describes both sides of a movement in the client's financial file."""
from decimal import Decimal

from backend.domain.models import CashMovement, Scenario


def is_cash(record):
    return record is not None and record.kind == "Cash" and "term" not in record.subtype.lower()


def postings(event, records):
    """Return signed changes to AUD positions. A positive debt change increases debt."""
    accounts = {r.id: r for r in records}
    source = accounts.get(event.source_id)
    target = accounts.get(event.target_id)
    cash, debt, fund = "Cash", "Loan", "Super"
    sides = {
        "Transfer": (cash, cash), "Loan repayment": (cash, debt),
        "Card repayment": (cash, debt), "Super withdrawal": (fund, cash),
        "Card purchase": (None, debt), "Income": (None, cash), "Expense": (cash, None),
        "Investment purchase": (cash, "Investments"), "Investment sale": ("Investments", cash),
        "Super rollover": (fund, fund),
    }
    for account, ref, required in zip((source, target), (event.source_id, event.target_id), sides[event.kind]):
        if required is None:
            if ref:
                raise ValueError("An external payment uses only one account in this file.")
        elif account is None or account.kind != required or (required == cash and not is_cash(account)):
            raise ValueError(f"Choose an eligible {required.lower()} account in this file.")
        elif account.is_investment_account:
            raise ValueError("Choose the holding being traded within the investment account.")
    if source and target and source.id == target.id:
        raise ValueError("Choose two different accounts.")
    if event.kind.startswith("Card") and "card" not in target.subtype.lower():
        raise ValueError("Choose a credit card for this movement.")
    if event.kind == "Investment sale" and event.book_value is None:
        raise ValueError("Enter the carrying value of the parcel sold.")
    changes = {}
    if source:
        debit = event.book_value if event.kind == "Investment sale" else event.amount
        changes[source.id] = -debit - (event.fee if is_cash(source) or event.kind == "Super rollover" else 0)
    if target:
        if event.kind == "Card purchase":
            changes[target.id] = event.amount + event.fee
        elif event.kind == "Investment purchase":
            changes[target.id] = event.book_value or event.amount
        elif event.kind == "Super rollover":
            changes[target.id] = event.amount
        elif target.kind == debt:
            changes[target.id] = -event.amount
        else:
            if not is_cash(source) and event.fee > event.amount:
                raise ValueError("The fee cannot exceed the payment received.")
            changes[target.id] = event.amount - (0 if is_cash(source) else event.fee)
    for account, rate in ((source, event.source_fx_rate), (target, event.target_fx_rate)):
        if account and account.details.currency not in (None, "AUD"):
            if not rate or not account.details.fx_rate:
                raise ValueError(f"Enter the transaction exchange rate and the valuation exchange rate for {account.name}.")
            changes[account.id] *= account.details.fx_rate / rate
    return changes


def apply_movement(file: Scenario, event: CashMovement) -> Scenario:
    from .finance import personal_factor

    existing = next((e for e in file.events if e.id == event.id), None)
    if existing:
        if existing == event:
            return file
        raise ValueError("A different movement already uses this identifier.")
    if not file.as_of or (file.kind == "Plan" and event.date < file.as_of):
        raise ValueError("Enter a date on or after the file date. Earlier transactions are already reflected in the opening balances.")
    if file.kind == "Actual" and event.date > file.as_of:
        raise ValueError("Use a Plan file to schedule future movements.")
    changes = postings(event, file.records)
    updated = file.model_copy(deep=True)
    if event.date == file.as_of:
        by_id = {r.id: r for r in updated.records}
        for rid, change in list(changes.items()):
            holding = by_id[rid]
            parent = by_id.get(holding.details.investment_account_id)
            if parent:
                if parent.as_of != event.date or holding.as_of != parent.as_of:
                    raise ValueError("Align the account and holding valuation dates with the posting date first.")
                if parent.details.valuation_method != "Holdings total":
                    changes[parent.id] = changes.get(parent.id, 0) + change
        for record in updated.records:
            if record.id not in changes:
                continue
            factor = personal_factor(record)
            if record.amount is None or not factor:
                raise ValueError(f"Confirm the balance, exchange rate and ownership for {record.name} first.")
            balance = (record.amount + changes[record.id] / factor).quantize(Decimal(".01"))
            if balance < 0 and not is_cash(record):
                raise ValueError(f"The movement exceeds the balance of {record.name}.")
            if record.reserved is not None and record.reserved > max(0, balance):
                raise ValueError(f"The movement would use reserved funds in {record.name}.")
            if is_cash(record) and record.details.available_balance is not None:
                available = (record.details.available_balance + changes[record.id] / factor).quantize(Decimal(".01"))
                if available < (record.reserved or 0):
                    raise ValueError(f"The movement exceeds the available funds in {record.name}.")
                record.details.available_balance = available
            if record.kind == "Investments" and record.units is not None and record.price is not None:
                if record.price == 0:
                    raise ValueError("Enter a current unit price before posting a trade.")
                record.units = balance / record.price
            record.amount = balance
    updated.events.append(event)
    return Scenario.model_validate(updated.model_dump())

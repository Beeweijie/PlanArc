"""Bounded, like-for-like investment cost illustration. Not a return forecast."""
from decimal import Decimal as D, ROUND_HALF_UP
import json
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from backend.clients.repository import read, persist
from backend.clients.workspace import payload
from backend.core.database import transaction
from backend.domain.record_details import SuperReview

catalogue = json.loads(Path(__file__).with_name("super_products.json").read_text(encoding="utf8"))
router = APIRouter(prefix="/api")


class Assumptions(BaseModel):
    model_config=ConfigDict(extra="forbid")
    amount: D = Field(gt=0,le=10**12)
    cash_pct: D = Field(ge=0,le=100)
    draw: D = Field(ge=0,le=10**12)
    order: Literal["Cash first","Proportional"]
    risk_limit: int = Field(ge=1,le=7)
    horizon: int = Field(ge=1,le=80)


class SaveReview(Assumptions):
    file_version:int
    record_id:str
    version:str
    fund_id:str
    option:str
    reason:str=Field(min_length=1,max_length=1200,pattern=r"\S")


def cents(n):
    return n.quantize(D(".01"),rounding=ROUND_HALF_UP)


def illustrate(inputs, fund, option):
    # Apply disclosed rates once to each opening sleeve. No rebalancing or gross growth.
    share=inputs.cash_pct/100
    cash=inputs.amount*share
    other=inputs.amount-cash
    cf,of=D(str(fund["cashFee"]))/100,D(str(option["fee"]))/100
    rate=cf*share+of*(1-share)
    fees=gap=D(0)
    for _ in range(5):
        fees+=cash*cf+other*of
        cash*=1-cf
        other*=1-of
        total=cash+other
        paid=min(total,inputs.draw)
        gap+=inputs.draw-paid
        from_cash=min(paid,cash) if inputs.order=="Cash first" else (paid*cash/total if total else D(0))
        cash=max(D(0),cash-from_cash)
        other=max(D(0),other-(paid-from_cash))
    flags=[]
    if share<1:
        if option["risk"]>inputs.risk_limit:
            flags.append("Above risk limit")
        if option["years"]>inputs.horizon:
            flags.append("Longer horizon needed")
    if gap>0:
        flags.append("Draw not covered")
    if share==1:
        flags.append("Cash only")
    return dict(rate=rate*100,cost=cents(rate*inputs.amount),cash_year_five=cents(cash),
                closing=cents(cash+other),gap=cents(gap),fees=cents(fees),flags=flags)


@router.get("/super/catalogue")
def products():
    return catalogue


@router.post("/super/compare")
def compare(inputs:Assumptions):
    return {fund["id"]:{o["name"]:illustrate(inputs,fund,o) for o in fund["options"]} for fund in catalogue["funds"]}


@router.post("/clients/{cid}/files/{fid}/super-review")
def save_review(cid:str,fid:str,inputs:SaveReview):
    if inputs.version!=catalogue["version"]:
        raise HTTPException(409,"Product data changed. Refresh the comparison first.")
    fund=next((f for f in catalogue["funds"] if f["id"]==inputs.fund_id),None)
    option=next((o for o in (fund or {}).get("options",[]) if o["name"]==inputs.option),None)
    if not option:
        raise HTTPException(422,"Select a published option for this fund.")
    output=illustrate(inputs,fund,option)
    with transaction(write=True) as db:
        old=read(db,cid)
        new=old.model_copy(deep=True)
        file=next((f for f in new.plans if f.id==fid),None)
        if not file or file.version!=inputs.file_version:
            raise HTTPException(409,"The file changed. Refresh and review the latest balance.")
        account=next((r for r in file.records if r.id==inputs.record_id and r.kind=="Super"),None)
        if not account:
            raise HTTPException(422,"Choose a Super account in this file.")
        account.details.super_review=SuperReview(
            fund=fund["name"],product=fund["product"],option=option["name"],version=inputs.version,
            reason=inputs.reason.strip(),**inputs.model_dump(include=set(Assumptions.model_fields)),
            **{k:output[k] for k in ("rate","cost","cash_year_five","closing")})
        file.version+=1
        saved=persist(db,old,new)
    return payload(saved)

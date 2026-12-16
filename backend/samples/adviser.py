from backend.domain.models import Client, History, Note, Record, Scenario


def example():
    day = "2026-12-10"
    def record(rid, name, kind, subtype, amount, **kwargs):
        return Record(id=rid,name=name,kind=kind,subtype=subtype,amount=amount,as_of=day,**kwargs)
    records = [
        record("home","Primary residence","Property","Owner occupied",740000,notes="Client estimate of the current market value."),
        record("everyday","Everyday account","Cash","Transaction account",12400),
        record("reserve","Emergency savings","Cash","Savings account",20000,reserved=20000),
        record("invest","ETF portfolio","Investments","Exchange-traded fund",58300),
        record("super","Superannuation fund","Super","Accumulation",138500),
        record("mortgage","Home loan","Loan","Principal and interest",420000,years=23,related="home",source="Client estimate"),
        record("salary","Take-home salary","Income","Employment",8500),
        record("living","Household expenses","Expense","Living costs",4400),
        record("repayment","Regular mortgage payment","Expense","Loan repayments",2600,related="mortgage")]
    values = [481000,487600,485300,498400,500000,509700,510900,521300,520000,533600,538400]
    return Client(id="alex-chen",name="Alex Chen",records=records,
        history=[History(date=f"2026-{i:02d}-28",worth=v) for i,v in enumerate(values,1)],
        plans=[Scenario(id="mortgage-first",name="Mortgage first",mortgage=1500,invest=0,loan_id="mortgage",
                        as_of=day,records=[r.model_copy(deep=True) for r in records]),
               Scenario(id="mortgage-invest",name="Mortgage and investing",mortgage=1000,invest=500,loan_id="mortgage",
                        as_of=day,records=[r.model_copy(deep=True) for r in records]),
               Scenario(id="recorded-position",name="Recorded financial position",kind="Actual",as_of=day,
                        records=[r.model_copy(deep=True) for r in records])],
        meetings=[Note(id="review",title="Financial planning review",day="2026-12-10",sample=True,
            body="Alex wants to repay the home loan sooner and start investing. Compare two uses for the $1,500 monthly surplus. Keep $20,000 available for emergencies. Obtain the current loan rate before comparing interest savings.")])

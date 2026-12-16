// Events follow the displayed retirement years, including any change of price basis.
export function retirementEvents(files, series, comparable) {
  const events = new Map();
  const add = (year, kind, label, side, amount) => {
    const key = JSON.stringify([year,kind,label]);
    let event = events.get(key);
    if (!event) {
      event = {year,kind,label,side,amount};
      events.set(key,event);
    } else {
      if (event.side !== side) event.side = null;
      if (event.amount !== amount) event.amount = null;
    }
  };
  series.forEach((rows,i)=>{
    const settings = files[i].planning?.retirement || {};
    for (const goal of settings.goals || []) {
      const start = Number(goal.start_year), next = start + Number(goal.duration);
      const first = rows[start-1];
      if (!first || !(goal.annual_amount>0)) continue;
      const once = Number(goal.duration)===1;
      add(start, "goal", goal.name+(once?"":" starts"), i, Number(goal.annual_amount)*first.real);
      if (!once && rows[next-1]) add(next,"end",goal.name+" ends",i);
    }
    if (rows[0]?.once>0) add(1,"goal","One-off spending",i,rows[0].once);
    // A payment can start before any of it is used for spending.
    const sources=(settings.income_sources || []).filter(s=>s.kind==="Government payment" && Number(s.annual_net)>0);
    const first = Math.min(...sources.map(s=>Number(s.from_year)));
    const pension = Math.min(...sources.filter(s=>/pension/i.test(s.name)).map(s=>Number(s.from_year)));
    if (rows[first-1] && first!==pension) add(first,"payment","Government payments start",i);
    if (rows[pension-1]) add(pension,"pension","Pension starts",i);
    const empty = rows.find(r=>r.balance===0);
    if (empty) add(empty.row.year,"depleted","Super ends",i);
  });
  if (comparable && series.length===2) {
    let previous = 0;
    for (let i=0; i<Math.min(series[0].length, series[1].length); i++) {
      const left=series[0][i].balance, right=series[1][i].balance;
      if (left==null || right==null) { previous=0; continue; }
      const sign=Math.sign(Math.round(right*100)-Math.round(left*100));
      if (!sign) continue;
      if (previous && previous!==sign) add(i+1,"cross","Balances cross",null);
      previous=sign;
    }
  }
  const last=Math.max(...series.map(rows=>rows.length));
  if (last) add(last,"final","Final year",null);
  return [...events.values()].sort((a,b)=>a.year-b.year).map(event=>{
    const side=event.side;
    const prefix=series.length===2 && side!=null ? (side===0?"Left · ":"Right · ") : "";
    return {...event,label:prefix+event.label};
  });
}

import {ageOn, shortDate} from "../../shared/format.js";
import {financialPosition, comparableAmount, positionMeasures, recordGroup} from "../files/financialPosition.js";
import {comparisonBasis} from "../planning/priceBasis.js";
import {superWithdrawal} from "../planning/retirementSeries.js";

export const sections = {
  forecast:"Balance forecast", loan:"Loans & credit", invest:"Investments",
  cash:"Monthly cash flow", assets:"Assets & liabilities", bank:"Cash & deposits",
  property:"Property & other assets", super12:"Super before retirement",
  income:"Income & expenses", events:"Cash movements", tax:"Personal tax",
  recon:"Plan vs Actual", gap:"Spending shortfall", super:"Super in retirement",
  budget:"Retirement budget", fund:"Retirement funding"
};
export const ids=Object.keys(sections);
export const modes={gap:"Shortfall",super:"Super balance",budget:"Budget",fund:"Funding"};
export const groups={
  loan:["Loan"], invest:["Investments"], bank:["Cash","Term deposit"],
  property:["Property","Other asset"], super12:["Super"], income:["Income","Expense"]
};
const taxMeasures=[["Taxable income","taxable_income"],["Personal tax","personal_tax"],
  ["Tax already paid","tax_paid"],["Payable (+) / refund (−)","balance_due"],
  ["Super contributions tax","super_tax"],["After-tax cash","after_tax_cash"]];
const cents=n=>n==null?null:Math.round(Number(n)*100);
export const differs=([a,b])=>a!=null&&b!=null&&cents(a)!==cents(b);
const different=([a,b])=>JSON.stringify(a)!==JSON.stringify(b);
const same=([a,b])=>a!=null&&a===b;
const numeric=v=>v==null||v===""?null:Number(v);
const cashFmt=new Intl.NumberFormat("en-AU",{style:"currency",currency:"AUD",minimumFractionDigits:0,maximumFractionDigits:2});
export const money=n=>n==null?"—":cashFmt.format(n);
export function delta([a,b]){
  if(a==null||b==null)return "—";
  const d=cents(b)-cents(a);
  return (d>0?"+":"")+money(d/100);
}
export function milestone(file,report,key){
  if(!report?.rows?.length)return "Pending";
  if(key==="super_depleted_date"&&!report.has_super_funding)return "No Super selected";
  const date=report[key];
  if(!date)return "Beyond projection";
  const age=ageOn(file.planning.retirement.date_of_birth,date);
  return age==null?shortDate(date):"Age "+age;
}

// Identity is useful to match individual records, but never a strategy change by itself.
function recordSignature(file,keys){
  return file.records.filter(r=>keys.includes(recordGroup(r))).map(({id:_id,name:_name,...fields})=>
    JSON.stringify(fields)).sort();
}
const goalsOf=r=>(r.goals||[]).map(g=>[g.name,g.start_year,g.duration,numeric(g.annual_amount)]);
const eventSignature=f=>(f.events||[]).map(({id:_id,...e})=>JSON.stringify(e)).sort();

function accountName(file,id){
  const records=file.records || [];
  const record=records.find(r=>r.id===id);
  if(!record)return "Unmatched account ("+id+")";
  return records.some(r=>r.id!==id&&r.name===record.name) ? record.name+" ("+id+")" : record.name;
}
function fundingOrder(file,accounts=[]){
  return accounts.map(a=>[
    accountName(file,a.record_id),
    a.at_retirement!=null&&"opening "+money(a.at_retirement),
    a.access_date&&"from "+shortDate(a.access_date),
    a.minimum_draw_pct!=null&&"minimum "+Number(a.minimum_draw_pct)+"%",
  ].filter(Boolean).join(" · ")).join(" → ") || "None selected";
}
function incomeSchedule(file,sources=[]){
  return sources.map(s=>[
    s.name, s.kind, money(s.annual_net)+" net / year",
    s.to_year==null?"from year "+(s.from_year??1):"years "+(s.from_year??1)+"–"+s.to_year,
    s.indexed===false?"fixed":"indexed",
    s.record_id&&accountName(file,s.record_id),
  ].filter(Boolean).join(" · ")).sort().join("\n") || "None entered";
}
export function inputs(files,ret=files.map(f=>f.planning?.retirement||{})){
  const entries=[];
  const add=(label,values,format=String)=>entries.push({label,values:values.map(x=>x==null?"Not set":format(x)),changed:different(values)});
  const plan=(label,key,format)=>add(label,files.map(f=>numeric(f[key])),format);
  const retirement=(label,key,format)=>add(label,ret.map(r=>key==="retirement_date"?r[key]??null:numeric(r[key])),format);
  const percent=x=>Number(x)+"%";
  plan("Extra repayment / month","mortgage",money);
  plan("Investment / month","invest",money);
  plan("Investment return","return_rate",percent);
  plan("Forecast years","years");
  retirement("Retirement age","retirement_age");
  retirement("Retirement date","retirement_date",shortDate);
  retirement("Base annual budget","annual_target",money);
  retirement("First-year one-off expense","one_off",money);
  retirement("Cash reserve","cash_reserve",money);
  retirement("Target closing balance","terminal_target",money);
  add("Funding order",ret.map((r,i)=>fundingOrder(files[i],r.funding_accounts)));
  add("Retirement income",ret.map((r,i)=>incomeSchedule(files[i],r.income_sources)));
  add("Government payments",ret.map(r=>r.pension_status??null));
  add("Income reviewed",ret.map(r=>r.income_reviewed??false),v=>v?"Yes":"No");
  add("Funding reviewed",ret.map(r=>r.funding_reviewed??false),v=>v?"Yes":"No");
  add("Additional goals",ret.map(goalsOf),gs=>gs.map(([name,start,length,n])=>
    name+" · "+money(n)+(length===1?" once · Year "+start:" / year · Years "+start+"–"+(Number(start)+Number(length)-1))).join(", ")||"None");
  add("Annual Super withdrawal",ret.map(r=>numeric(r.annual_super_draw)??"As needed"),v=>typeof v==="number"?money(v):v);
  retirement("Inflation","inflation_pct",percent);
  retirement("Retirement net return","net_return_pct",percent);
  retirement("Retirement years","years");
  for(const [id,keys] of Object.entries(groups)){
    if(!different(files.map(f=>recordSignature(f,keys))))continue;
    const values=files.map(f=>f.records.filter(r=>keys.includes(recordGroup(r))).map(r=>r.name).join(", ")||"None");
    entries.push({label:sections[id]+" · records",values,changed:true});
  }
  if(different(files.map(eventSignature)))
    entries.push({label:"Cash movements",values:files.map(f=>(f.events||[]).length+" events"),changed:true});
  return entries;
}

export function comparison(files,results,annualRate,future=false){
  const positions=files.map((f,i)=>financialPosition(f.records,results[i].position,f.confirmed_empty_groups));
  const reports=results.map(r=>r.planning?.retirement);
  const ret=files.map(f=>f.planning?.retirement||{});
  const tax=results.map(r=>r.planning?.tax);
  const plans=files.map(f=>f.kind==="Plan");
  const both=plans.every(Boolean), one=plans[0]!==plans[1];
  const end=results.map((r,i)=>plans[i]?r.ending_position:null);
  const aligned=same(end.map(e=>e?.date));
  const rows={}, statuses={}, summaries={};
  const values=fn=>files.map((file,i)=>fn(file,i));
  const row=(label,read,match=true)=>({label,values:values(read),match});
  const group=(i,key)=>positions[i].groups.find(g=>g.key===key);
  const balance=(label,k)=>row(label,(_,i)=>group(i,k).value);
  const close=(label,k)=>row(label,(_,i)=>end[i]?.[k],aligned);
  const contribution=(label,k)=>row(label,(f,i)=>plans[i]?results[i][k]:null,aligned&&same(files.map(f=>f.as_of)));
  const atEnd=both?positionMeasures.map(([label,k])=>close(label,k)):[];
  const opening=positions[0].groups.filter(g=>!g.monthly&&positions.some((_,i)=>{
    const v=group(i,g.key);return v.confirmedEmpty||v.members.length;
  })).map(g=>balance(g.label,g.key));
  opening.push(row("Total assets",(_,i)=>positions[i].assets),row("Net worth",(_,i)=>positions[i].worth));
  rows.assets=opening;
  rows.cash=[balance("Monthly income","Income"),balance("Monthly expenses","Expense"),
    row("Before allocations",(_,i)=>positions[i].surplus),row("Extra repayment / month",f=>numeric(f.mortgage)),
    row("Investment / month",f=>numeric(f.invest)),row("Remaining / month",(_,i)=>plans[i]?results[i].unallocated:positions[i].surplus)];
  rows.income=rows.cash.slice(0,3);
  rows.loan=[balance("Opening debt","Loan"),rows.cash[3],contribution("Extra paid","extra"),
    contribution("Interest saved vs no extra","interest_saved"),close("Closing debt","debt")];
  rows.invest=[balance("Opening investments","Investments"),rows.cash[4],contribution("Contributions","invested"),
    contribution("Value of contributions","investment_value"),close("Closing investments","investments")];
  rows.bank=[balance("Liquid cash","Cash"),balance("Term deposits","Term deposit"),close("Closing cash","cash"),close("Closing deposits","deposits")];
  rows.property=[balance("Property","Property"),balance("Other assets","Other asset"),close("Closing property","property"),close("Closing other assets","other")];
  rows.super12=[balance("Opening Super","Super"),close("Closing Super","super")];
  rows.tax=taxMeasures.map(([label,key])=>row(label,(_,i)=>tax[i]?.[key],same(tax.map(t=>t?.financial_year))));
  const hasChange=list=>list.some(r=>r.match&&differs(r.values));
  const anyData=list=>list.some(r=>r.values.some(v=>v!=null));
  for(const id of Object.keys(rows)){
    if(!both&&id!=="tax")rows[id]=rows[id].filter(r=>r.match||one);
    const list=id==="assets"?[...opening,...atEnd]:rows[id];
    const recordsChanged=groups[id]&&different(files.map(f=>recordSignature(f,groups[id])));
    const change=recordsChanged||hasChange(list)||
      (id==="loan"&&different(files.map(f=>f.loan_id)))||
      (id==="invest"&&different(files.map(f=>numeric(f.return_rate))))||
      (id==="income"&&hasChange(rows.income));
    statuses[id]=change?"Changed":anyData(list)?"Unchanged":"Not applicable";
    const final=list.filter(r=>r.match&&differs(r.values)).at(-1);
    if(final)summaries[id]=final.label+" · "+delta(final.values);
  }
  if(tax.some(t=>!t||t.personal_tax==null)||!same(tax.map(t=>t?.financial_year)))statuses.tax="Pending";
  if(statuses.tax==="Unchanged"&&different(files.map(f=>f.planning?.tax)))statuses.tax="Changed";
  if(positions.some(p=>p.worth==null)&&statuses.assets!=="Changed")statuses.assets="Pending";
  if(rows.cash.at(-1).values.some(n=>n==null)&&statuses.cash!=="Changed")statuses.cash="Pending";
  if(results.some(r=>r.missing)&&statuses.loan!=="Changed")statuses.loan="Pending";
  if(statuses.cash==="Changed"&&!differs(rows.cash.at(-1).values)&&rows.cash.at(-1).values.every(n=>n!=null))
    summaries.cash="Both have "+money(rows.cash.at(-1).values[0])+" left / month";
  const eventsChanged=different(files.map(eventSignature));
  statuses.events=eventsChanged||both&&(statuses.cash==="Changed"||differs(results.map(r=>r.ending_position?.interest)))?"Changed":
    one?"Plan only":files.some(f=>f.events?.length)||both?"Unchanged":"Pending";
  const trends=results.map(r=>r.trend||[]);
  const matching=new Map(trends[1].map(p=>[p.date,p]));
  const keys=["worth","cash","debt","super"];
  const changedKeys=keys.filter(k=>trends[0].some(p=>differs([p[k],matching.get(p.date)?.[k]])));
  const horizon=different(files.map(f=>[f.as_of,f.years]));
  statuses.forecast=!plans.some(Boolean)?"Not applicable":one?"Plan only":trends.some(t=>!t.length)?"Pending":
    changedKeys.length||horizon?"Changed":"Unchanged";
  if(changedKeys.includes("super"))statuses.super12="Changed";
  if(changedKeys.includes("debt"))statuses.loan="Changed";
  if(changedKeys.includes("cash"))statuses.bank="Changed";
  const planIndex=plans.indexOf(true),actualDate=files.find(f=>f.kind==="Actual")?.as_of;
  const inRange=one&&actualDate>=files[planIndex].as_of&&actualDate<=end[planIndex]?.date;
  statuses.recon=!inRange?"Not applicable":actualDate===files[planIndex].as_of?
    (hasChange(opening)?"Changed":"Unchanged"):"Review";
  const basis=comparisonBasis(files,annualRate);
  const hasRet=ret.some(r=>r.annual_target!=null||r.goals?.length);
  const retirementSeries=(id,r,i)=>r.rows.map(t=>{
    const factor=future?Number(t.spending_price_factor):basis.factors[i], real=x=>cents(Number(x)*factor/Number(t.spending_price_factor));
    if(id==="super"){
      const draw=superWithdrawal(files[i].records,t.draws);
      return [cents(Number(t.super_closing_today)*factor),draw==null?null:real(draw),real(t.spending_sources.super)];
    }
    if(id==="gap")return real(t.gap);
    if(id==="budget")return real(t.target);
    return Object.values(t.spending_sources).map(real);
  });
  for(const id of Object.keys(modes)){
    const fieldChange=id==="budget"&&different(ret.map(r=>[goalsOf(r),r.retirement_age,r.retirement_date,r.annual_target,numeric(r.one_off)]))||
      id==="fund"&&different(ret.map(r=>[r.funding_accounts,r.annual_super_draw,r.income_sources]))||
      id==="super"&&different(ret.map(r=>[r.annual_super_draw,r.net_return_pct]));
    statuses[id]=!hasRet?"Not applicable":!basis||reports.some(r=>!r?.rows?.length)?"Pending":
      fieldChange||different(reports.map((r,i)=>retirementSeries(id,r,i)))?"Changed":"Unchanged";
  }
  const milestones={};
  for(const [id,k] of [["gap","first_shortfall_date"],["super","super_depleted_date"]]){
    const pair=reports.map((r,i)=>milestone(files[i],r,k));
    milestones[id]=pair[0]===pair[1]?pair[0]+" · both":pair.join(" → ");
    const label=id==="super"?"Super ends":"First shortfall";
    summaries[id]=pair.every(s=>s==="Beyond projection")?
      (id==="super"?"Both plans retain Super through the projection":"Neither plan has a projected shortfall")
      :label+" · "+milestones[id];
  }
  const changed=ids.filter(id=>statuses[id]==="Changed");
  const measure=changedKeys.includes("debt")?"Outstanding debt":({cash:"Liquid cash",super:"Superannuation"})[changedKeys[0]]||"Net worth";
  return {positions,reports,rows,atEnd,aligned,end,tax,statuses,summaries,changed,measure,milestones,hasRet,one,both};
}

export function recordRows(files,results,id){
  const records=files.map(f=>f.records.filter(r=>groups[id].includes(recordGroup(r))));
  const keys=new Set(records.flat().map(r=>r.id));
  return [...keys].map(key=>{
    const pair=records.map(rs=>rs.find(r=>r.id===key));
    return {label:[...new Set(pair.filter(Boolean).map(r=>r.name))].join(" / "),
      values:pair.map((r,i)=>comparableAmount(r,results[i].position)),match:pair.every(Boolean),records:pair};
  });
}

export function arrange(model){
  const visible=ids.filter(k=>["Changed","Review"].includes(model.statuses[k]));
  if(model.statuses.forecast==="Plan only")visible.push("forecast");
  const firstGap=visible.includes("gap")?Math.min(...model.reports.map(r=>r?.rows?.find(t=>Number(t.gap)>0)?.year||Infinity)):Infinity;
  const firstGoal=visible.includes("super")?Math.min(...model.reports.map(r=>r?.rows?.find(t=>Number(t.goals_today)>0)?.year||Infinity)):Infinity;
  return {order:[...visible,...ids.filter(k=>!visible.includes(k))],visible,open:visible.slice(0,2),
    measure:model.measure,atEnd:model.aligned,months:12,year:Number.isFinite(firstGap)?firstGap:Number.isFinite(firstGoal)?firstGoal:1};
}
export function validLayout(value){
  const valid=arr=>Array.isArray(arr)&&new Set(arr).size===arr.length&&arr.every(k=>ids.includes(k));
  return !!value&&valid(value.order)&&value.order.length===ids.length&&valid(value.visible)&&valid(value.open);
}

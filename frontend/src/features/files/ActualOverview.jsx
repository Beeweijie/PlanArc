import React, {useState} from "react";
import { Icon } from "../../shared/ui";
import { financialPosition, positionAmount, comparableAmount } from "./financialPosition";
import { types } from "./recordTypes";
import { AssetMix, BalanceBridge } from "./PositionCharts";
import { AssetAllocation, CashFlowReport } from "./FinancialReports";
import { ActualMenu } from "./ActualMenu";
import { ActualReview } from "./ActualUpdates";
import "./actual-overview.css";

const destinations = {Cash:"cash", "Term deposit":"term-deposits", Property:"property", Investments:"investments", Super:"super",
  "Other asset":"other-assets", Loan:"debts", Income:"income", Expense:"expenses"};
const entries = {
  Cash:["Transaction account","Bank account"], "Term deposit":["Term deposit","Term deposit"],
  Property:["Owner occupied","Property"], Investments:["Investment account","Investment"],
  Super:["Accumulation","Super account"], "Other asset":["Vehicle","Other asset"],
  Loan:["Principal and interest","Debt"], Income:["Employment","Income"], Expense:["Living costs","Expense"],
};

function Figures({pos, groups, totals, prefs, setEdit, worthLabel}) {
  const [selected,select] = useState("");
  const available = pos.cash==null ? pos.cash : totals?.available_cash==null ? null : Number(totals.available_cash);
  const metrics = [
    ...(prefs.net ? [[worthLabel,pos.worth,pos.groups.filter(g=>!g.monthly)]] : []),
    ...(prefs.cash ? [["Available cash",available,[groups.Cash]]] : []),
    ...(prefs.surplus ? [[pos.surplus<0?"Monthly deficit":"Monthly surplus",pos.surplus,[groups.Income,groups.Expense]]] : []),
    ...(prefs.net ? [["Super balance",groups.Super.value,[groups.Super]]] : []),
  ];
  const active = metrics.find(([label])=>label===selected);
  const records = active?.[2].flatMap(g=>g.members);
  return <section className="actual-figures" aria-label="Recorded financial position">
    <div className="actual-measures">
      {metrics.map(([label,value,list])=><button key={label} aria-expanded={selected===label}
        disabled={!list.some(g=>g.members.length)} onClick={()=>select(label===selected?"":label)}>
        <span>{label} <Icon name="down" size={13}/></span>
        <b className={value==null?"unavailable":value<0?"negative":""}>{value===undefined?"Not recorded":positionAmount(value)}</b>
      </button>)}
    </div>
    {!!records?.length && <div className="actual-breakdown">
      {records.map(r=><button key={r.id} onClick={()=>setEdit(r)}>
        <Icon name={types[r.kind].icon} size={16}/><span>{r.name}</span>
        <small>{selected==="Available cash"?"After reserves":r.kind}</small>
        <b>{positionAmount(selected==="Available cash"?totals.cash_accounts?.[r.id]?.available??null:comparableAmount(r,totals))}
          {active[2][0].monthly?" / mo":""}</b><Icon name="edit" size={14}/>
      </button>)}
    </div>}
  </section>;
}

function Switch({label,options,second,onChange}) {
  return <div className="statement-switch" role="group" aria-label={label}>
    {options.map((option,i)=><button key={option} aria-pressed={second===!!i} onClick={()=>onChange(!!i)}>{option}</button>)}
  </div>;
}

function SectionTitle({title, kinds, add}) {
  const trigger = <><Icon name="plus" size={14}/>Add</>;
  return <div className="statement-title"><h3>{title}</h3>
    {kinds.length===1 ?
      <button className="statement-add" aria-label={"Add "+entries[kinds[0]][1].toLowerCase()} onClick={()=>add(kinds[0])}>{trigger}</button> :
      <ActualMenu label="Add asset" trigger={trigger} actions={kinds.map(k=>[entries[k][1],()=>add(k)])}/>}
  </div>;
}

function Total({label,value,final=false}) {
  return <div className={final?"statement-result":"statement-total"}>
    <span>{label}</span><b className={value<0?"negative":""}>{positionAmount(value)}</b>
  </div>;
}

function RecordLine({record,edit,amount,label=record.name,icon=false}) {
  return <button className="statement-line" title={"Edit "+record.name} onClick={()=>edit(record)}>
    {icon && <Icon name={types[record.kind].icon} size={16}/>}
    <span>{label}</span><b>{positionAmount(amount)}</b><Icon name="edit" size={14}/>
  </button>;
}

function AssetRow({group,totals,edit,add}) {
  const [open,setOpen]=useState(false);
  const {key,label,members,value}=group;
  if (key!=="Cash" && members.length===1)
    return <RecordLine record={members[0]} amount={value} label={label} icon edit={edit}/>;
  return <>
    <button className="statement-line" aria-expanded={open} onClick={()=>setOpen(!open)}>
      <Icon name={types[key].icon} size={16}/><span>{label}</span>
      <b>{positionAmount(value)}</b><Icon name={open?"down":"chevron"} size={14}/>
    </button>
    {open && <div className="statement-accounts">
      {members.map(r=><RecordLine key={r.id} record={r} amount={comparableAmount(r,totals)} edit={edit}/>)}
      <button className="statement-add" onClick={()=>add(key)}><Icon name="plus" size={14}/>
        Add {key==="Cash"?"account":entries[key][1].toLowerCase()}</button>
    </div>}
  </>;
}

function RecordGroup({group,add,edit,totals,annual=false}) {
  const scale = v=>v==null?v:v*(annual?12:1);
  const title = group.key==="Loan"?"Liabilities":group.label;
  return <div className="statement-block">
    <SectionTitle title={title} kinds={[group.key]} add={add}/>
    {group.members.map(r=><RecordLine key={r.id} record={r} edit={edit} amount={scale(comparableAmount(r,totals))}/>)}
    {!group.members.length && <p>{group.confirmedEmpty?"Confirmed none":"Not recorded"}</p>}
    <Total label={"Total "+title.toLowerCase()} value={scale(group.value)}/>
  </div>;
}

function BalanceSheet({assets,pos,groups,totals,edit,add,worthLabel,prefs,navigateSection}) {
  const [chart,setChart]=useState(false);
  const deposits=[groups.Cash,groups["Term deposit"]].filter(g=>g.members.length);
  const rows=[{key:"Cash",label:"Cash & deposits",members:deposits.flatMap(g=>g.members),
    value:deposits.some(g=>g.value==null)?null:deposits.reduce((sum,g)=>sum+g.value,0)},
    ...assets.filter(g=>g.key!=="Cash" && g.key!=="Term deposit")].filter(g=>g.members.length);
  const showChart = chart && prefs.mix && rows.length>0;
  return <section className="panel actual-statement">
    <header><h2>Assets &amp; liabilities</h2>
      {prefs.mix && rows.length>0 && <Switch label="Asset view" options={["Table","Chart"]} second={chart} onChange={setChart}/>}
    </header>
    <div className="statement-block">
      <SectionTitle title="Assets" kinds={["Cash","Term deposit","Property","Investments","Super","Other asset"]} add={add}/>
      {showChart ? <AssetMix items={assets} total={pos.assets} navigate={navigateSection}/> :
        rows.map(group=><AssetRow key={group.key} {...{group,totals,edit,add}}/>)}
      {!rows.length && <p>{assets.length===6?"Confirmed none":"No assets recorded"}</p>}
      <Total label="Total assets" value={assets.length?pos.assets:undefined}/>
    </div>
    <RecordGroup group={groups.Loan} {...{add,edit,totals}}/>
    <Total final label={worthLabel} value={pos.worth}/>
  </section>;
}

function CashFlow({groups,pos,totals,edit,add,navigateSection}) {
  const [annual,setAnnual]=useState(false);
  return <section className="panel actual-statement">
    <header><h2>Income &amp; expenses</h2>
      <Switch label="Cash flow period" options={["Monthly","Annual"]} second={annual} onChange={setAnnual}/>
    </header>
    {[groups.Income,groups.Expense].map(group=>
      <RecordGroup key={group.key} {...{group,totals,edit,add,annual}}/>)}
    <Total final label={(annual?"Annualised":"Monthly")+(pos.surplus<0?" deficit":" surplus")}
      value={annual && pos.surplus!=null ? pos.surplus*12 : pos.surplus}/>
    {!annual && pos.surplus!=null && <details className="monthly-flow-details">
      <summary>Average monthly cash flow</summary>
      <BalanceBridge income={groups.Income.value} expense={groups.Expense.value}
        surplus={pos.surplus} navigate={navigateSection}/>
    </details>}
  </section>;
}

export function ActualOverview(props) {
  const {file,totals,prefs,navigateSection,setEdit,openCustom}=props;
  const pos=financialPosition(file.records,totals,file.confirmed_empty_groups);
  const groups=Object.fromEntries(pos.groups.map(g=>[g.key,g]));
  const assets=pos.groups.filter(g=>!g.monthly && g.key!=="Loan" && (g.members.length || g.confirmedEmpty))
    .map(g=>({...g,id:destinations[g.key]}));
  const worthLabel=pos.worth!=null && (groups.Loan.value==null || !assets.length)?"Recorded net worth":"Net worth";
  const add = key=>setEdit({create:true,kind:key==="Term deposit"?"Cash":key,subtype:entries[key][0]});
  return <div className="advice-overview actual-home">
    {(prefs.net||prefs.cash||prefs.surplus) ?
      <Figures {...{pos,groups,totals,prefs,setEdit,worthLabel}}/> :
      <button className="link" onClick={openCustom}>Customise overview</button>}
    {(prefs.net||prefs.surplus) && <div className="actual-pair">
      {prefs.net && <BalanceSheet edit={setEdit} {...{assets,pos,groups,totals,add,worthLabel,prefs,navigateSection}}/>}
      {prefs.surplus && <CashFlow edit={setEdit} {...{groups,pos,totals,add,navigateSection}}/>}
    </div>}
    {prefs.mix && <AssetAllocation file={file} totals={totals} navigate={navigateSection}/>}
    {prefs.surplus && <CashFlowReport file={file} clientId={props.client.id} navigate={navigateSection} edit={setEdit}/>}
    <ActualReview {...props} groups={pos.groups} openGroup={key=>navigateSection(destinations[key])}/>
  </div>;
}

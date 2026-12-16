import React, {useEffect, useState} from "react";
import {shortDate} from "../../shared/format";
import {api} from "../../shared/api";
import {CompareForecast} from "./CompareForecast";
import {PlanReview} from "./CompareAnalysis";
import {YearFunding} from "../planning/YearFunding";
import {delta, money, groups, recordRows, modes} from "./comparisonModel";
import {MovementTrail} from "../planning/Movements";

function Amounts({rows,files}){
  const changes=rows.map(r=>r.match && r.values.every(v=>v!=null)?r.values[1]-r.values[0]:0);
  const max=Math.max(0,...changes.map(Math.abs));
  return <div className="diff-scroll"><table className="diff-table">
    <thead><tr><th>Measure</th>{files.map((f,i)=><th scope="col" key={f.id}><span className={"cmp-legend side-"+i}>{i?"Right":"Left"}</span></th>)}
      {max>0 && <th className="diff-scale"><span>Less</span><span>More</span></th>}<th>Right − left</th></tr></thead>
    <tbody>{rows.map(({label,values,match,records},j)=>{
      const size=max?Math.abs(changes[j])/max*50:0;
      return <tr key={j}><th scope="row">{label}{records&&!match&&<small>{records[0]?"Left only":"Right only"}</small>}</th>
        {values.map((v,i)=><td key={i}>{v===null?"Pending":money(v)}
          {records?.[i]&&<><small>{[records[i].subtype,records[i].rate!=null&&records[i].rate+"%",records[i].frequency].filter(Boolean).join(" · ")}</small>
            <MovementTrail file={files[i]} record={records[i]}/></>}
        </td>)}
        {max>0&&<td aria-hidden="true"><div className="diff-axis">{size>0&&<i className={changes[j]<0?"decrease":""} style={{width:size+"%",left:(changes[j]<0?50-size:50)+"%"}}/>}</div></td>}
        <td>{match?delta(values):"—"}</td></tr>;
    })}</tbody></table></div>;
}

function usePeriod(clientId,file,draft,months){
  const [reply,setReply]=useState();
  const path=draft?null:"/clients/"+clientId+"/files/"+file.id+"/cash-summary?months="+months;
  const version=file.version;
  useEffect(()=>{
    if(!path)return;
    let active=true;
    api(path).then(data=>{if(active)setReply({path,version,data})},
      error=>{if(active)setReply({path,version,error:error.message})});
    return ()=>{active=false};
  },[path,version]);
  if(!path)return {error:"Save the draft to calculate period totals."};
  return reply?.path===path&&reply.version===version?reply:{};
}

function PeriodFlows({clientId,files,drafts,layout,update}){
  const {months}=layout;
  const a=usePeriod(clientId,files[0],drafts[files[0].id],months);
  const b=usePeriod(clientId,files[1],drafts[files[1].id],months);
  const match=!!a.data&&a.data.start===b.data?.start&&a.data.end===b.data?.end;
  const rows=[["Cash inflow","inflow"],["Cash outflow","outflow"],["Net cash flow","net"],["Interest received","interest_received"],["Interest paid","interest_paid"]]
    .map(([label,k])=>({label,values:[a.data?.[k],b.data?.[k]],match}));
  return <>
    <label className="cmp-inline">Period <select value={months} onChange={e=>update({months:Number(e.target.value)})}>
      {[1,3,12].map(n=><option key={n} value={n}>{n} month{n===1?"":"s"}</option>)}</select></label>
    {[a,b].map(({data,error},i)=><p className="cmp-caption" key={i}>{i?"Right":"Left"} · {files[i].kind==="Plan"?"Forecast":"Recorded"} · {error||(data?
      shortDate(data.start)+" – "+shortDate(data.end)+(data.net==null?" · Incomplete or not recorded":""):"Loading…")}</p>)}
    <Amounts rows={rows} files={files}/>
    <p className="cmp-caption">Interest is included in the totals. {!match&&"Only matching periods have a difference."}</p>
    {files.map(f=>f.events?.length>0&&<details key={f.id}><summary>{f.name} · All file movements ({f.events.length})</summary>
      {f.events.map(e=><p key={e.id}>{shortDate(e.date)} · {e.kind} · {money(e.amount)}</p>)}</details>)}
  </>;
}

export function ComparisonSection(props){
  const {id,model,files,results,layout,update,selection,clientId,chartMode,annualRate}=props;
  const {rows,reports,statuses,aligned,one,end,atEnd}=model;
  if(statuses[id]==="Not applicable")return <p className="cmp-caption">{id==="recon"?
    "Select a Plan and an Actual dated within its forecast period.":id==="forecast"?"Select at least one Plan for a forecast.":"No applicable records in this comparison."}</p>;
  if(id==="forecast")return <CompareForecast {...{files,results,positions:model.positions}} metric={layout.measure}
    onMetric={measure=>update({measure})} date={layout.date} onDate={date=>update({date})}/>;
  if(id==="recon")return <PlanReview files={files} results={results} clientId={clientId} expanded/>;
  if(id==="events")return <PeriodFlows {...props}/>;
  if(modes[id])return <>
    {reports.map((r,i)=>r?.issues?.[0]&&<p className="cmp-caption" key={i}>{files[i].name} · {r.issues[0]}</p>)}
    <YearFunding {...{files,reports,selection,chartMode,annualRate}} fixedMode={modes[id]}/>
  </>;
  const details=groups[id]?recordRows(files,results,id):[];
  const closing=id==="assets"&&model.both&&layout.atEnd;
  return <>
    {id==="assets"&&model.both&&<label className="cmp-inline">Balance date
      <select value={closing?"end":"opening"} onChange={e=>update({atEnd:e.target.value==="end"})}>
        <option value="opening">At file dates</option><option value="end">At forecast end</option>
      </select></label>}
    {id==="tax"&&model.tax.map((t,i)=><p key={i} className="cmp-caption">{files[i].name} · {t?.financial_year||"Financial year pending"} {t?.issues?.[0]}</p>)}
    {id==="invest"&&<p className="cmp-caption">Annual return on new contributions · {files.map(f=>f.return_rate==null?"Not set":f.return_rate+"%").join(" / ")}</p>}
    {id==="loan"&&results.map((r,i)=>r.missing&&<p className="cmp-caption" key={i}>{files[i].name} · {r.missing}</p>)}
    {id==="cash"&&<div className="cmp-allocation">{files.map((f,i)=>{
      const parts=[Number(f.mortgage),Number(f.invest),rows.cash.at(-1).values[i]];
      const total=parts.reduce((a,b)=>a+b,0);
      if(parts[2]==null||total<=0||parts.some(n=>n<0))return null;
      return <div key={i}><b className={"side-"+i}>{i?"Right":"Left"}</b> · Extra repayment {money(parts[0])} · Investment {money(parts[1])} · Remaining {money(parts[2])}
        <div>{parts.map((v,j)=><i key={j} style={{width:v/total*100+"%"}}/>)}</div></div>;
    })}</div>}
    <Amounts rows={closing?atEnd:rows[id]} files={files}/>
    {id==="super12"&&files.map(f=>f.records.map(r=>{const s=r.details?.super_review;return s&&<p className="cmp-caption" key={f.id+r.id}>
      {f.name} · {s.fund} · {s.option} · Year 1 investment costs {money(s.cost)} · Separate zero-growth illustration</p>}))}
    {(closing||groups[id]&&id!=="income")&&(one||model.both)&&<p className="cmp-caption">Forecast end · {end.map(e=>e?shortDate(e.date):"Actual only").join(" / ")} {!aligned&&"Only matching forecast dates have a closing difference."}</p>}
    {details.length>0&&<details className="cmp-sub"><summary>File records ({details.length})</summary><Amounts rows={details} files={files}/></details>}
  </>;
}

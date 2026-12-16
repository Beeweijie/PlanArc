import {usePlanDestination} from "../clients/CaseDestination";
import React,{useState} from "react";
import {api} from "../../shared/api";
import {money,shortDate} from "../../shared/format";

export function DraftReview({cases,draft,turns,path,approveDraft,navigate}){
  const destination=usePlanDestination(cases,draft.source.id);
  const [data,setData]=useState(draft.proposal);
  const [result,setResult]=useState(draft.preview);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  function edit(patch){setData({...data,...patch});setResult(null);setError("");}
  function update(i,patch){edit({goals:data.goals.map((g,j)=>i===j?{...g,...patch}:g)});}
  function evidence(n,change){
    return <div className="turn-evidence">
      <select aria-label="Client evidence" value={n??""} onChange={e=>change(+e.target.value)}>
        <option value="" disabled>Choose turn</option>
        {turns.map((t,i)=>t.role==="Client" && <option key={i} value={i+1}>Client #{i+1}</option>)}
      </select>
      {n && <button className="link" onClick={()=>navigate("Transcript",n)}>{turns[n-1]?.text}</button>}
    </div>;
  }
  async function send(confirmed){
    setError("");setBusy(true);
    try{
      const response=await api(path+(confirmed?"/approve":"/review"),"POST",{destination_case_id:destination.id,scope:draft.scope,proposal:data,confirmed,mode:draft.mode});
      if(confirmed) approveDraft(response); else setResult(response);
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const num=e=>e.target.value==="" ? null : Number(e.target.value);
  return <fieldset className="draft-review" disabled={busy}>
    <h3>Review proposed changes</h3>
    <small>Based on {draft.source.name} · v{draft.source.version}. The source and meeting note stay unchanged.</small>
    {destination.field}
    <label>Plan name<input maxLength={90} value={data.name} onChange={e=>edit({name:e.target.value})}/></label>
    <label>Conversation summary<textarea rows={2} value={data.summary} onChange={e=>edit({summary:e.target.value})}/></label>
    <label>Follow-up<textarea rows={2} value={data.follow_up} onChange={e=>edit({follow_up:e.target.value})}/></label>
    <label>Retirement age<input type="number" min={0} max={120} placeholder="Use starting file" value={data.retirement_age??""} onChange={e=>edit({retirement_age:num(e)})}/></label>
    {data.retirement_age!=null && evidence(data.age_evidence,n=>edit({age_evidence:n}))}
    {data.goals.map((g,i)=><section className="draft-goal" key={i}>
      <div className="assist-header"><strong>Extra spending {i+1}</strong>
      <button className="link" onClick={()=>edit({goals:data.goals.filter((_,k)=>k!==i)})}>Remove goal</button></div>
      <label>Goal<input value={g.name} onChange={e=>update(i,{name:e.target.value})}/></label>
      <div className="draft-grid three">{[["annual_amount","Extra AUD / year"],["start_year","Start year"],["duration","Years"]].map(([k,label])=>
        <label key={k}>{label}<input type="number" value={g[k]??""} min={k==="annual_amount"?0:1} placeholder="Confirm" onChange={e=>update(i,{[k]:num(e)})}/></label>)}</div>
      {evidence(g.evidence,n=>update(i,{evidence:n}))}
    </section>)}
    <button className="link" onClick={()=>edit({goals:[...data.goals,{name:"",annual_amount:null,start_year:null,duration:null,evidence:turns.findIndex(t=>t.role==="Client")+1}]})}>Add spending goal</button>
    <details open={Boolean(data.invest||data.mortgage)}><summary>Monthly allocations</summary>
      {draft.source.kind === "Plan" && <small>Zero keeps the existing amount · Loan {money(draft.source.mortgage)} · Investments {money(draft.source.invest)}</small>}
      <div className="draft-grid">{[["mortgage","Extra loan payment"],["invest","Investments"]].map(([k,label])=>
        <label key={k}>{label}<input type="number" min={0} value={data[k]} onChange={e=>edit({[k]:num(e)??0})}/></label>)}</div>
      {evidence(data.allocation_evidence,n=>edit({allocation_evidence:n}))}</details>
    {result && <div className="draft-result" role="status">
      {result.issues.length>0?result.issues.join(" "):result.first_budget!=null?<><strong>Year 1 budget {money(result.first_budget)}</strong>
        <span>First shortfall · {result.first_gap?shortDate(result.first_gap):"Covered throughout"}</span></>:"Retirement forecast pending."}
      {result.notes?.map(n=><small key={n}>{n}</small>)}</div>}
    {error && <p className="error" role="alert">{error}</p>}
    {!result ? <button className="btn primary" onClick={()=>send(false)}>Check changes</button> :
      <button className="btn primary" disabled={destination.required || !!result.issues.length} onClick={()=>send(true)}>Confirm & create plan</button>}
  </fieldset>;
}

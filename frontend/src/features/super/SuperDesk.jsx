import React,{useEffect,useState} from "react";
import {api} from "../../shared/api";
import {money,shortDate} from "../../shared/format";
import "./super.css";

const riskNames=["","Very low","Low","Low to medium","Medium","Medium to high","High","Very high"];
const pct=n=>Number(Number(n).toFixed(3))+"%";
const precise=n=>Number(n).toLocaleString("en-AU",{style:"currency",currency:"AUD"});
const ref=(href,title)=><a target="_blank" rel="noreferrer" href={href}>{title}</a>;
const summary=review=>review.fund+" · "+pct(100-review.cash_pct)+" "+review.option+" / "+pct(review.cash_pct)+" Cash";

function Mix({option,cash}){
  const invested=1-cash/100;
  const au=option.assets["Australian shares"]*invested;
  const intl=option.assets["International shares"]*invested;
  const weights=[au,intl,Math.max(0,100-cash-au-intl),+cash];
  const categories=["Australian shares","International shares","Other exposures","Cash option"];
  return <div className="super-mix" role="img" aria-label={weights.map((v,i)=>categories[i]+" "+pct(v)).join(", ")}>
    {weights.map((v,i)=><span key={i} style={{width:v+"%"}} title={categories[i]+" "+pct(v)}/>)}
  </div>;
}

function OptionBreakdown({fund,option,input,out,winner,pick}){
  const invested=input.amount*(1-input.cash_pct/100);
  return <section className="super-breakdown">
    <h3>{fund.name}</h3><p>{fund.product} · {option.name}</p>
    <dl className="super-values">
      <div><dt>{option.name} allocation</dt><dd>{money(invested)}</dd></div>
      <div><dt>Separate Cash allocation</dt><dd>{money(input.amount-invested)}</dd></div>
      <div><dt>Published investment costs</dt><dd>{pct(option.fee)} / {pct(fund.cashFee)} Cash</dd></div>
      <div><dt>Blended cost per year</dt><dd>{out ? pct(out.rate) : "—"}</dd></div>
    </dl>
    <details><summary>Target allocation inside {option.name}</summary>
      <dl className="super-values">{Object.entries(option.assets).map(([label,weight])=><div key={label}>
        <dt>{label}</dt><dd>{pct(weight)} · {money(invested*weight/100)}</dd></div>)}</dl>
      <small>Strategic weights, not current holdings. Cash within an option cannot be withdrawn separately.</small>
    </details>
    <h4>Five-year illustration</h4>
    <dl className="super-values">{[["Investment costs","fees"],["Cash option remaining","cash_year_five"],["Total remaining","closing"],["Unfunded withdrawals","gap"]].map(([label,k])=>
      <div key={k}><dt>{label}</dt><dd>{out ? money(out[k]) : "—"}</dd></div>)}</dl>
    <p className="super-sources">{ref(option.url,"Option guide")} · {ref(fund.cashUrl,"Cash & fees")}
      {fund.id==="art" && <> · {ref(fund.allocationUrl,"Allocation table")}</>}</p>
    <button className={"btn"+(winner?" primary":"")} aria-pressed={winner} onClick={pick}>{winner?"Selected for review":"Select for review"}</button>
  </section>;
}

function Research({catalogue,account,balance,clientId,file,updateWorkspace}){
  const {funds,version}=catalogue;
  const saved=account?.details?.super_review;
  const previous=funds.find(f=>f.name===saved?.fund);
  const defaults={amount:balance??"",cash_pct:0,draw:0,order:"Cash first",horizon:10,risk_limit:6};
  const [input,change]=useState(()=>saved?Object.fromEntries(Object.keys(defaults).map(k=>[k,saved[k]])):defaults);
  const [names,setNames]=useState(()=>Object.fromEntries(funds.map(f=>[f.id,previous===f && f.options.some(o=>o.name===saved.option)?saved.option:f.options[0].name])));
  const [pair,setPair]=useState([previous?.id||"aus",previous?.id==="art"?"aus":"art"]);
  const [selection,select]=useState(previous?.id||"");
  const [response,setResponse]=useState(null);
  const [reason,setReason]=useState(saved?.reason||"");
  const [saving,setSaving]=useState(false);
  const [status,setStatus]=useState("");
  const key=JSON.stringify(input);
  const valid=input.amount>0 && input.amount<=1e12 && input.draw!=="" && input.draw>=0 && input.draw<=1e12 &&
    input.cash_pct!=="" && input.cash_pct>=0 && input.cash_pct<=100 && +input.horizon>=1 && +input.horizon<=80 && Number.isInteger(+input.horizon);
  const result=valid && response?.key===key ? response.data : null;
  const row=f=>result?.[f.id]?.[names[f.id]];
  const option=f=>f.options.find(o=>o.name===names[f.id]);
  const focus=funds.find(f=>f.id===selection);
  const [left,right]=pair.map(id=>funds.find(f=>f.id===id));
  const costDifference=result ? Math.round(Number(row(right).cost)*100)-Math.round(Number(row(left).cost)*100) : null;
  useEffect(()=>{
    if(!valid) return;
    let cancelled=false;
    const timer=setTimeout(()=>api("/super/compare","POST",JSON.parse(key)).then(data=>{
      if(!cancelled)setResponse({key,data});
    }).catch(e=>{if(!cancelled)setResponse({key,error:e.message});}),180);
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[key,valid]);
  function resetSelection(){select("");setStatus("");}
  function update(k,value){change({...input,[k]:value});resetSelection();}
  function field(key,label,min,max){
    return <label>{label}<input type="number" min={min} max={max} step={key==="horizon"?1:"any"}
      value={input[key]} onChange={e=>update(key,e.target.value)}/></label>;
  }
  async function store(){
    setSaving(true);setStatus("");
    try{
      const data=await api("/clients/"+encodeURIComponent(clientId)+"/files/"+encodeURIComponent(file.id)+"/super-review","POST",
        {...input,version,file_version:file.version,record_id:account.id,fund_id:selection,option:names[selection],reason});
      updateWorkspace(data);
      setStatus("Review saved to "+account.name+". Account balances and retirement assumptions are unchanged.");
    }catch(e){setStatus(e.message);}finally{setSaving(false);}
  }
  return <fieldset disabled={saving} className="super-research">
    <div className="super-inputs">
      {field("amount","Balance to compare (AUD)",1,1e12)}
      {field("cash_pct","Cash option (%)",0,100)}
      {field("draw","Annual draw (AUD)",0,1e12)}
      <label>Withdrawal order<select value={input.order} onChange={e=>update("order",e.target.value)}>
        <option>Cash first</option><option>Proportional</option></select></label>
      {field("horizon","Investment years",1,80)}
      <label>Maximum option risk<select value={input.risk_limit} onChange={e=>update("risk_limit",+e.target.value)}>
        {riskNames.map((r,i)=>i>0 && <option key={r} value={i}>{r}</option>)}</select></label>
    </div>
    <small>Illustrative starting settings. Confirm the client’s horizon and risk tolerance. Risk refers to the diversified option alone.</small>
    {balance!=null && Number(input.amount)!==Number(balance) && <button className="link" onClick={()=>update("amount",balance)}>Use recorded balance · {money(balance)}</button>}
    {!valid ? <p role="alert">Enter a positive balance, 0–100% Cash, a non-negative draw and 1–80 whole years.</p> :
      response?.key===key && response.error && <p role="alert">{response.error}</p>}
    <div className="super-matchup">
      {pair.map((id,i)=><label key={i} className={i?"fund-right":"fund-left"}>{i?"Right fund":"Left fund"}
        <select value={id} onChange={e=>{
          setPair(pair.map((v,j)=>i===j?e.target.value:v));resetSelection();
        }}>{funds.map(f=><option key={f.id} value={f.id} disabled={pair[1-i]===f.id}>{f.name}</option>)}</select>
      </label>)}
      <div className="pair-comment" role="status">
        <span>Estimated first-year investment costs</span>
        <strong>{costDifference==null ? (valid && response?.key!==key?"Calculating…":"—") :
          costDifference===0 ? precise(row(left).cost)+" for each fund" :
          (costDifference>0 ? left : right).name+" costs "+precise(Math.abs(costDifference)/100)+" less"}</strong>
      </div>
    </div>
    <div className="super-key">{["Australian shares","International shares","Other exposures","Cash option"].map(s=><span key={s}>{s}</span>)}</div>
    <div className="super-scroll"><table className="fund-table">
      <thead><tr><th scope="col">Fund / pension</th><th scope="col">Investment option</th><th scope="col">Target mix</th>
        <th scope="col">Risk / horizon</th><th scope="col">Year 1 costs</th><th scope="col">Review flags</th></tr></thead>
      <tbody>{funds.map(f=>{
        const o=option(f),out=row(f);
        const side=f.id===left.id?"left":f.id===right.id?"right":undefined;
        return <tr key={f.id} data-paired={!!side} data-side={side}>
          <th scope="row">{f.name}<small>{f.product}</small></th>
          <td><select aria-label={f.name+" option"} value={names[f.id]} onChange={e=>{setNames({...names,[f.id]:e.target.value});resetSelection();}}>
            {f.options.map(o=><option key={o.name}>{o.name}</option>)}</select></td>
          <td>{valid && <Mix option={o} cash={input.cash_pct}/>}</td>
          <td>{riskNames[o.risk]}<small>{o.years}+ years</small></td>
          <td><b>{out?precise(out.cost):"—"}</b><small>{out?pct(out.rate)+" p.a.":" "}</small></td>
          <td className={out?.flags.length?"review-flags":""}>{out ? out.flags.join(" · ")||"Within inputs" : "—"}</td>
        </tr>;
      })}</tbody></table></div>
    <p className="super-fine">Indicative investment and transaction costs only. Administration, advice, insurance, tax and switching costs are excluded. A match on these inputs alone does not establish suitability.</p>
    <p className="super-fine">Five years at zero gross growth, with annual fees deducted before each fixed year-end draw. No rebalancing. Check available payment methods and minimum pension payments in the PDS. This illustration is separate from the retirement forecast.</p>
    <div className="super-pair">{[left,right].map(f=><OptionBreakdown key={f.id} input={input} option={option(f)}
      fund={f} out={row(f)} winner={selection===f.id} pick={()=>{select(f.id);setStatus("");}}/>)}</div>
    {focus && account && <div className="review-save">
      <label>Why consider {focus.name} · {names[focus.id]}?<textarea rows={2} maxLength={1200} value={reason}
        onChange={e=>setReason(e.target.value)} placeholder="Record the trade-offs, any flags and what still needs checking."/></label>
      {row(focus)?.flags.length>0 && <p className="review-flags">{row(focus).flags.join(" · ")}</p>}
      <button className="btn primary" onClick={store} disabled={!reason.trim()||!result||saving}>{saving?"Saving…":saved?"Update product review":"Save product review"}</button>
      <small>Stores research on this account. No transfer, investment change or modification to the household forecast.</small>
    </div>}
    {!account && <p>Add a Super account below to keep a product review with this file.</p>}
    {status && <p role="status">{status}</p>}
    <details className="super-method"><summary>Sources and scope · {shortDate(version)}</summary>
      <p>Top five by total fund investments, {ref(catalogue.rankingUrl,"APRA Table 4")}, {shortDate(catalogue.ranked)}. Size is unrelated to performance. Selected retirement options only. Recheck current terms before advice.</p>
      {funds.map((f,i)=><p key={f.id}>{i+1}. {f.name} · A${(f.investments/1000).toFixed(1)}bn · {ref(option(f).url,names[f.id])} · {ref(f.cashUrl,"Cash")}</p>)}
    </details>
  </fieldset>;
}

export function SuperDesk({file,clientId,totals,updateWorkspace}){
  const accounts=file.records.filter(r=>r.kind==="Super");
  const [id,setId]=useState("");
  const account=accounts.find(r=>r.id===id)||accounts[0];
  const balance=account?totals?.record_amounts?.[account.id]:null;
  const saved=account?.details.super_review;
  const [open,setOpen]=useState(false);
  const [catalogue,setCatalogue]=useState(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    if(open&&!catalogue)api("/super/catalogue").then(setCatalogue).catch(e=>setError(e.message));
  },[open,catalogue]);
  return <section className="panel super-desk" aria-label="Super product comparison">
    <div className="super-heading"><div><h2>Retirement investment options</h2>
      <small>Five Australian funds · account-based pensions · AUD</small></div>
      {accounts.length>0 && <label>Super account<select value={account.id} onChange={e=>setId(e.target.value)}>
        {accounts.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>}
      <button className="btn primary" aria-expanded={open} onClick={()=>{setOpen(!open);setError("");}}>{open?"Close comparison":"Compare Super products"}</button>
    </div>
    {saved && <details className="super-method"><summary>Saved review · {summary(saved)}</summary>
      <p>{saved.reason}</p>
      <p>Reviewed {money(saved.amount)} · {saved.order} · {money(saved.draw)} annual draw · {saved.horizon} years · risk limit {riskNames[saved.risk_limit]}</p>
      <p>Year 1 costs {precise(saved.cost)} · Year 5 balance {money(saved.closing)} including {money(saved.cash_year_five)} in Cash · product data {shortDate(saved.version)}</p>
      {balance!=null && Number(balance)!==Number(saved.amount) && <p className="review-flags">Recorded balance is now {money(balance)}. This review uses a different balance.</p>}
      </details>}
    {open && (error?<p role="alert">{error}</p>:catalogue?<Research key={account?.id||"new"} {...{account,balance,file,clientId,catalogue,updateWorkspace}}/>:<p role="status">Loading product data…</p>)}
  </section>;
}

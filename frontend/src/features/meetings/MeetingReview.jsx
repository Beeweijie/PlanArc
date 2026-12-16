import {usePlanDestination} from "../clients/CaseDestination";
import React,{useState} from "react";
import {api} from "../../shared/api";
import {Icon,Modal} from "../../shared/ui";
import {shortDate,money} from "../../shared/format";
import {DraftReview} from "./DraftReview";
import "./assistant.css";

function FileChoice({label,files,selected,choose}){
  return <label className="mw-field">{label}
    <select value={selected?.id||""} onChange={e=>choose(e.target.value)}>
      {!selected && <option value="">Choose a file</option>}
      {files.map(f=><option key={f.id} value={f.id}>{f.name} · {f.kind} v{f.version} · {shortDate(f.as_of)}</option>)}
    </select>
  </label>;
}

export function citation(n,navigate){
  return n ? <button className="link mw-cite" onClick={()=>navigate("Transcript",n)}>Turn {n} <Icon name="arrow" size={13}/></button> : null;
}

export function Facts({review,actual,actuals,chooseActual,run,updateWorkspace,path,notify,busy,navigate,openFile,children,locked}){
  const [ids,setIds]=useState([]),[confirm,setConfirm]=useState(false);
  const entries=review?.changes||[];
  const chosen=entries.filter(v=>ids.includes(v.record));
  function apply(){
    run("Updating the selected Actual…",async()=>{
      const workspace=await api(path+"/apply-facts","POST",{source_id:actual.id,source_version:actual.version,revision:review.revision,records:ids});
      setConfirm(false);setIds([]);updateWorkspace(workspace);notify("Actual updated. Existing plans are unchanged.");
    });
  }
  return <section className="panel mw-section">
    <div className="mw-title"><h2>Financial updates</h2>{actual && <button className="link" disabled={locked} onClick={()=>openFile(actual.id)}>Open Actual</button>}</div>
    {children}
    <fieldset disabled={locked}>
    {actuals.length ? <FileChoice label="Check against" files={actuals} selected={actual} choose={chooseActual}/> :
      <button className="link" onClick={()=>openFile("")}>Add an Actual to check balances</button>}
    {entries.map(v=><div className="mw-balance" key={v.record}>
      <label className="mw-check">
        {v.current!==v.proposed && <input type="checkbox" checked={ids.includes(v.record)}
          onChange={e=>setIds(e.target.checked?[...ids,v.record]:ids.filter(id=>id!==v.record))}/>}
        {v.label}
      </label>
      <span>{v.current===v.proposed?"Matches Actual · "+money(v.current):(v.current==null?"Unknown":money(v.current))+" → "+money(v.proposed)}</span>
      {citation(v.turn,navigate)}
    </div>)}
    {actual && !entries.length && <p>{!review?"Checking balances…":review.client_turns?"No explicit cash balance matched an account name.":"Save a transcript with client turns to check cash balances."}</p>}
    {!!chosen.length && <button className="btn primary" onClick={()=>setConfirm(true)}>Review {chosen.length} update{chosen.length===1?"":"s"}</button>}
    </fieldset>
    {confirm && <Modal title="Confirm Actual update" onClose={()=>!busy&&setConfirm(false)}>
      <h3>{actual.name} · v{actual.version} → v{actual.version+1}</h3>
      <p>Check these amounts against the balance date of {shortDate(actual.as_of)}. Existing plans will keep their saved values.</p>
      {chosen.map(v=><p key={v.record}>{v.label} · {v.current==null?"Unknown":money(v.current)} → <b>{money(v.proposed)}</b></p>)}
      <div className="dialog-actions"><button className="btn" disabled={!!busy} onClick={()=>setConfirm(false)}>Cancel</button>
        <button className="btn primary" disabled={!!busy} onClick={()=>{setConfirm(false);apply();}}>Confirm update</button></div>
    </Modal>}
  </section>;
}

export function instruction(s){
  return money(s.amount)+" extra per year · "+(s.years===1?"Year "+s.start:"Years "+s.start+"–"+(s.start+s.years-1));
}

function Suggestions({client,owner,source,review,path,run,updateWorkspace,busy,notify,navigate,meeting}){
  const [selected,setSelected]=useState({});
  const [titles,setTitles]=useState({});
  const [confirm,setConfirm]=useState(false);
  const destination=usePlanDestination(owner ? undefined : client.cases,source.id);
  const suggestions=review?.suggestions||[];
  const title=s=>titles[s.key]??(s.name+" · "+money(s.amount)+" a year");
  const chosen=suggestions.filter(s=>selected[s.key]);
  function create(){
    setConfirm(false);
    run("Creating selected plans…",async()=>{
      const result=await api(path+"/plans","POST",{revision:review.revision,source_id:source.id,source_version:source.version,
        destination_case_id:destination.id, selections:chosen.map(s=>({key:s.key,title:title(s).trim()}))});
      updateWorkspace(result);notify("Selected plans saved.");
    });
  }
  const settings=source.planning.retirement;
  return <section className="panel mw-section">
    <h2>Suggested plans</h2>
    {meeting.insights?.scenarios.filter(s=>!s.spending).map((s,i)=><div key={i} className="mw-fact">
      <span>{s.text}<br/><small>For manual review</small></span>{citation(s.turn,navigate)}
    </div>)}
    {suggestions.length ? <>
      <p>{meeting.insights?"From saved analysis.":"One alternative per stated goal."} Each starts from {source.name} v{source.version}.
        {review.age!=null && " Retirement age "+review.age+" applies to each."}</p>
      {suggestions.map(s=>{
        const replaces=settings.goals.find(g=>[s.name.toLowerCase(),"retirement "+s.name.toLowerCase()].includes(g.name.toLowerCase()));
        return <div className="mw-proposal" key={s.key}>
          <div className="mw-title"><label className="mw-check"><input type="checkbox" checked={!!selected[s.key]} onChange={e=>setSelected({...selected,[s.key]:e.target.checked})}/>{s.name} · {instruction(s)}</label>
            {citation(s.turn,navigate)}</div>
          <p>“{meeting.transcript[s.turn-1].text}”</p>
          {s.adviser_adjusted && <small className="ma-adjusted">Adviser-adjusted figures · Check the original request above.</small>}
          {replaces && <small>Replaces {replaces.name} at {money(replaces.annual_amount)} a year in the new plan.</small>}
          {selected[s.key] && <label className="mw-field">Plan name<input maxLength={90} value={title(s)} onChange={e=>setTitles({...titles,[s.key]:e.target.value})}/></label>}
        </div>;
      })}
      <button className="btn primary" disabled={!!busy||!chosen.length||chosen.some(s=>!title(s).trim())} onClick={()=>setConfirm(true)}>Review selected ({chosen.length})</button>
    </> : <p>No complete spending alternatives found. Add a transcript, review a draft or create a plan manually.</p>}
    {confirm && <Modal title="Review selected plans" onClose={()=>setConfirm(false)}>
      <p>Based on {source.name} v{source.version}. Each plan is independent. The source stays unchanged.</p>
      {review.age!=null && <p>Retirement age · {review.age}</p>}
      {destination.field}
      {chosen.map(s=><p key={s.key}><b>{title(s)}</b><br/>{instruction(s)}
        {s.adviser_adjusted && <small className="ma-adjusted">Adjusted by adviser · Turn {s.turn}</small>}</p>)}
      <div className="dialog-actions"><button className="btn" onClick={()=>setConfirm(false)}>Cancel</button>
        <button className="btn primary" disabled={destination.required} onClick={create}>Create {chosen.length} plan{chosen.length===1?"":"s"}</button></div>
    </Modal>}
  </section>;
}

function Assisted({owner,meeting,path,caps,client,source,busy,run,approveDraft,navigate}){
  const [choice,setMode]=useState(""),[consent,setConsent]=useState(false),[draft,setDraft]=useState(null);
  const mode=choice || (caps.codex?"codex":"local");
  const external=mode==="codex" || mode==="openai";
  const turns=meeting.transcript;
  function generate(){
    const scope={source_id:source.id,source_version:source.version,revision:client.revision};
    run(mode==="codex"?"Preparing a draft with Codex CLI…":"Preparing a draft…",async()=>{
      setConsent(false);
      const response=await api(path+"/draft","POST",{mode,scope,consent});
      setDraft({...response,scope,source,mode});
    });
  }
  return <section className="panel mw-section transcript-desk">
    <h2>Draft from transcript</h2>
    <p>Combine supported client requests in a single editable proposal.</p>
    {!turns.some(t=>t.role==="Client") ? <button className="link" onClick={()=>navigate("Transcript")}>Add client turns in Transcript</button> :
    <>
      <label className="mw-field">Drafting method<select value={mode} disabled={!!busy} onChange={e=>{setMode(e.target.value);setConsent(false);setDraft(null);}}>
        <option value="local">Local rules + MCP</option>{caps.semantic && <option value="semantic">Local AI + MCP</option>}
        {import.meta.env.MODE !== "demo" && <option value="codex" disabled={!caps.codex}>Codex CLI + MCP{!caps.codex && " · unavailable"}</option>}
        {caps.openai && <option value="openai">OpenAI API + MCP</option>}
      </select></label>
      {external && <label className="assist-check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>I have permission to send adviser and client text and the planning horizon to OpenAI{mode==="codex"?" via Codex CLI":""}. Audio stays local.</label>}
      <button className="btn" disabled={!!busy||external&&!consent} onClick={generate}>Draft plan via MCP</button>
      {draft && <DraftReview cases={owner ? undefined : client.cases} {...{draft,turns,path,approveDraft,navigate}}/>}
    </>}
  </section>;
}

export function Plans(props){
  const {linked,sources,source,client,meeting,chooseSource,openFile,compare,create,onSample,notify,busy}=props;
  return <>
    <div className="mw-title mw-overline"><h2>Meeting plans</h2><div className="actions">
      {meeting.sample && <button className="btn" onClick={()=>onSample(meeting).catch(e=>notify(e.message))}>Use sample plans</button>}
      {linked.length>0 && sources.length>1 && <button className="btn" onClick={compare}>
        {linked.length===1 ? "Compare with source" : "Compare plans"}</button>}
      <button className="btn primary" disabled={!!busy} onClick={create}>{source?"Create plan from meeting":"Add Actual"}</button>
    </div></div>
    {!source ? <section className="panel mw-section">
      <h3>Start with the client’s current position</h3>
      <p>Add an Actual snapshot, then create a plan from it for this meeting.</p>
      <button className="link" onClick={()=>openFile("")}>Browse financial files</button>
    </section> : <section className="panel mw-section mw-base">
      <FileChoice label="Starting file" files={sources} selected={source} choose={chooseSource}/>
      <div><small>Base annual budget</small><b>{source?.planning.retirement.annual_target!=null?money(source.planning.retirement.annual_target):"Not set"}</b></div>
      <div><small>Super withdrawal</small><b>{source?.planning.retirement.annual_super_draw!=null?money(source.planning.retirement.annual_super_draw):"As needed"}</b></div>
    </section>}
    {source && <div className="mw-columns" key={source.id+":"+client.revision}>
      <div className="mw-stack"><Suggestions {...props}/><Assisted {...props}/></div>
      <section className="panel mw-section">
        <h2>Saved plans ({linked.length})</h2>
        {linked.length ? linked.map(f=>{
          const parent=sources.find(p=>p.id===f.copied_from);
          return <button key={f.id} className="mw-plan" onClick={()=>openFile(f.id)}>
            <span><b>{f.name} · v{f.version}</b><small>{parent?"From "+parent.name+(f.copied_version?" v"+f.copied_version:""):shortDate(f.as_of)}</small></span>
            <Icon name="chevron" size={15}/>
          </button>;
        }) : <p>Confirmed plans will appear here.</p>}
        <button className="link" onClick={()=>openFile("")}>All financial files <Icon name="arrow" size={14}/></button>
      </section>
    </div>}
  </>;
}

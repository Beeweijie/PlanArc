import React,{useState} from "react";
import {api} from "../../shared/api";
import {Icon,Modal} from "../../shared/ui";
import {money} from "../../shared/format";
import {goalDescription} from "../planning/SpendingGoals";
import {Facts,citation,instruction} from "./MeetingReview";
import "./analysis.css";

function localSummary(meeting,review){
  const age=review?.age??meeting.retirement_age;
  const parts=age!=null?["Target retirement age of "+age+"."]:[];
  if(review?.suggestions.length)parts.push(review.suggestions.map(s=>
    s.name+" at "+money(s.amount)+" a year for "+s.years+(s.years===1?" year":" years")).join(" / ")+".");
  else if(meeting.goals.length)parts.push(meeting.goals.map(g=>g.name+" · "+goalDescription(g)).join(". "));
  if(!parts.length && review?.client_turns)parts.push(meeting.transcript.find(t=>t.role==="Client").text.slice(0,600));
  return parts.join(" ");
}

function Consent({meeting,cancel,submit}){
  const [allow,setAllow]=useState(false);
  const count=meeting.transcript.filter(t=>["Client","Adviser"].includes(t.role)).length;
  return <Modal title="Analyse with Codex CLI" onClose={cancel}>
    <p>Send {count} saved Adviser and Client turns to OpenAI, including their text, roles and turn numbers. The transcript may contain personal information.</p>
    <p>Audio, internal notes and financial files stay on this computer. Review the result before saving. No Actual or Plan will change.</p>
    <label className="mw-check"><input type="checkbox" checked={allow} onChange={e=>setAllow(e.target.checked)}/>I have permission to send these turns for analysis.</label>
    <div className="dialog-actions"><button className="btn" onClick={cancel}>Cancel</button>
      <button className="btn primary" disabled={!allow} onClick={submit}>Generate preview</button></div>
  </Modal>;
}

function Spending({item,index,update}){
  const [editing,setEditing]=useState(false);
  const fields=[["name","Goal"],["amount","Annual extra ($)"],["start","First year"],["years","Years"]];
  return <>
    <button className="link ma-spend" aria-expanded={editing} onClick={()=>setEditing(!editing)}>
      {item.name||"Goal"} · {instruction(item)} <Icon name="edit" size={13}/>
    </button>
    {editing && <div className="ma-numbers">{fields.map(([key,label])=>
      <label className="mw-field" key={key}>{label}
        <input type={key==="name"?"text":"number"} aria-label={"Scenario "+index+" "+label}
          min={key==="amount"?0.01:1} step={key==="amount"?"0.01":1} max={key==="amount"?1e12:100}
          maxLength={100} value={item[key]} onChange={e=>update({...item,[key]:key==="name"||!e.target.value?e.target.value:Number(e.target.value)})}/>
      </label>)}
    </div>}
  </>;
}

function Points({items,label,change,go}){
  return items.map((item,i)=>{
    const patch=values=>change(items.map((value,j)=>j===i?{...value,...values}:value));
    return <div className="ma-point" key={i}>
      <div className="ma-line">
        <textarea rows={1} maxLength={600} aria-label={label+" "+(i+1)} value={item.text} onChange={e=>patch({text:e.target.value})}/>
        {citation(item.turn,go)}
        <button className="ma-remove" aria-label={"Remove "+label+" "+(i+1)} title="Remove from analysis"
          onClick={()=>change(items.filter((_,j)=>j!==i))}><Icon name="close" size={15}/></button>
      </div>
      {item.spending && <Spending item={item.spending} index={i+1} update={spending=>patch({spending,adviser_adjusted:true})}/>}
      {item.adviser_adjusted && <small className="ma-adjusted">Adjusted by adviser · Check against the original request.</small>}
      {item.spending===null && <small>For manual review</small>}
    </div>;
  });
}

function invalid(data){
  if(!data)return false;
  if([...data.objectives,...data.updates,...data.scenarios,...data.checks].some(p=>!p.text.trim()))return true;
  return data.scenarios.some(({spending:s})=>s && (!s.name.trim()||!(s.amount>0&&s.amount<=1e12)||
    !Number.isInteger(s.start)||!Number.isInteger(s.years)||s.start<1||s.years<1||s.start+s.years>101));
}

export function Analysis(props){
  const {meeting,client,actual,review,run,busy,write,setDirty,navigate,edit,notify,caps,path}=props;
  const [draft,setDraft]=useState(null),[preview,setPreview]=useState(false);
  const [ask,setAsk]=useState(false),[quote,setQuote]=useState(null);
  const data=draft?.insights??meeting.insights;
  const ready=!!review?.client_turns;
  const locked=!!draft||!!busy;
  const age=review?.age??meeting.retirement_age;
  const fallback=localSummary(meeting,review);
  function change(values){setDraft(old=>({...old,...values}));setDirty(true);}
  function clear(){setDraft(null);setPreview(false);setDirty(false);}
  function generate(){
    setAsk(false);
    run("Analysing the saved transcript with Codex CLI…",async()=>{
      const result=await api(path+"/analysis/preview","POST",{revision:client.revision,consent:true});
      change({insights:result.insights,analysis_summary:result.summary,follow_up:result.follow_up});
      setPreview(true);
    });
  }
  function save(){
    run("Saving meeting analysis…",async()=>{
      await write(draft);
      clear();notify("Meeting analysis saved. Financial files are unchanged.");
    });
  }
  function go(tab,n){
    if(draft)setQuote(n);
    else navigate(tab,n);
  }
  function points(key,label){
    return data && <Points items={data[key]} label={label} go={go} change={items=>change({insights:{...data,[key]:items}})}/>;
  }
  function field(key,label,placeholder,limit,refs){
    const saved=meeting[key]||"";
    const value=draft?.[key]??(saved||(key==="analysis_summary"&&!data?fallback:""));
    const turns=refs && data?.[refs];
    return <div className="mw-note">
      <label htmlFor={"meeting-"+key}>{label}<Icon name="edit" size={14}/></label>
      {preview && saved && saved!==value && <button className="link ma-keep" onClick={()=>
        change({[key]:saved,insights:{...data,[refs]:meeting.insights?.[refs]||[]}})}>Keep saved {key==="follow_up"?"follow-up":"summary"}</button>}
      <textarea id={"meeting-"+key} rows={2} maxLength={limit} value={value} placeholder={placeholder}
        onChange={e=>change({[key]:e.target.value})}/>
      {!!turns?.length && <div className="ma-sources"><small>Source turns</small>{[...new Set(turns)].map(n=>
        <button key={n} className="link" aria-label={label+" source turn "+n}
          title={meeting.transcript[n-1].text.slice(0,180)} onClick={()=>go("Transcript",n)}>{n}</button>)}</div>}
    </div>;
  }
  return <>
    <div className="mw-title mw-overline ma-toolbar">
      <div><h2>Meeting analysis</h2><small>{preview?"Codex CLI · Unsaved preview":meeting.transcript.length?
        meeting.transcript.length+" turns · "+(data?"Saved analysis":"Local rules"):"Save a transcript with client turns to start the review."}</small></div>
      <div className="actions">
        {draft ? <>
          <button className="btn" disabled={!!busy} onClick={clear}>{preview?"Discard preview":"Discard edits"}</button>
          <button className="btn primary" disabled={!!busy||invalid(data)} onClick={save}>{draft.insights?"Save analysis":"Save notes"}</button>
        </> : <>
          <button className="btn" disabled={!!busy} onClick={()=>navigate("Transcript")}>{meeting.transcript.length?"Review transcript":"Add transcript"}</button>
          {ready && import.meta.env.MODE !== "demo" && <button className="btn primary" disabled={!!busy||!caps.codex} onClick={()=>setAsk(true)}>
            {data?"Reanalyse with Codex":"Analyse with Codex"}</button>}
        </>}
      </div>
    </div>
    {preview && <p className="ma-status">Review the draft and its sources. Saving replaces the meeting analysis, summary and follow-up. Your adviser notes stay private.</p>}
    {!preview && meeting.transcript.length>0 && review && !ready && <p className="ma-status">Assign a Client role in Transcript to analyse client statements.</p>}
    {import.meta.env.MODE !== "demo" && ready && (caps.codex===false||caps.offline) && <p className="ma-status">Codex CLI unavailable. Local rules still work. Check the CLI installation and restart the local service.</p>}
    {invalid(data) && <p role="alert" className="error">Complete or remove blank items. Check the extra amount and the retirement years (1–100).</p>}
    <fieldset disabled={!!busy} className="mw-columns ma-layout">
      <div className="mw-stack">
        <section className="panel mw-section">
          {field("analysis_summary","Meeting summary","Add a short summary…",6000,"summary_turns")}
          <div className="mw-note">
            <div className="mw-title"><h2>Client objectives</h2><button className="link" disabled={locked} onClick={edit}>Edit details</button></div>
            {meeting.client_question && <p className="mw-question">{meeting.client_question}</p>}
            {points("objectives","Objective")}
            {!data && age!=null && <div className="mw-fact"><span>Retire at <b>{age}</b></span>{citation(review?.age_turn,go)}</div>}
            {!data && meeting.goals.map(g=><div key={g.id}>{g.name} · {goalDescription(g)}</div>)}
            {!meeting.client_question && (data?!data.objectives.length:!meeting.goals.length&&age==null) && <p>No objective recorded.</p>}
          </div>
          {field("follow_up","Follow-up","Add a follow-up for this case…",1200,"follow_up_turns")}
          {field("body","Adviser notes","Add a private note…")}
        </section>
        {(!!review?.warnings.length||!!data?.checks.length) && <section className="panel mw-section"><h2>Check with client</h2>
          {points("checks","Check")}{review?.warnings.map(v=><p key={v}>{v}</p>)}</section>}
      </div>
      <div className="mw-stack">
        <Facts key={client.revision+"-"+actual?.id} {...props} locked={locked}>
          {points("updates","Financial update")}
          {!!data?.updates.length && <small>Only cash balances matched against the transcript can update Actual.</small>}
        </Facts>
        <section className="panel mw-section">
          <div className="mw-title"><h2>Proposed scenarios</h2></div>
          {data?points("scenarios","Scenario"):review?.suggestions.map(s=><div className="mw-fact" key={s.key}>
            <span><b>{s.name}</b> · {instruction(s)}</span>{citation(s.turn,go)}</div>)}
          {!(data?data.scenarios.length:review?.suggestions.length) && <p>No specific alternatives identified.</p>}
          <button className="btn ma-plans" disabled={locked} onClick={()=>navigate("Plans")}>Review plans <Icon name="arrow" size={15}/></button>
        </section>
      </div>
    </fieldset>
    {ask && <Consent meeting={meeting} cancel={()=>setAsk(false)} submit={generate}/>}
    {quote && <Modal title={"Turn "+quote+" · "+meeting.transcript[quote-1].role} onClose={()=>setQuote(null)}>
      <p className="ma-quote">{meeting.transcript[quote-1].text}</p>
      <div className="dialog-actions"><button className="btn primary" onClick={()=>setQuote(null)}>Back to analysis</button></div>
    </Modal>}
  </>;
}

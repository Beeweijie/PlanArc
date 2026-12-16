import React, { useState, useEffect } from "react";
import { TranscriptDesk } from "./TranscriptDesk";
import { MeetingEditor } from "./MeetingEditor";
import { ClientMeetingLog } from "./MeetingLog";
import { Empty, Icon } from "../../shared/ui";
import { shortDate } from "../../shared/format";
import { CompareDialog, NewFile } from "../files/FileLibrary";
import { comparisonPair, previousPair, sortedFiles } from "../files/fileSelection";
import { api } from "../../shared/api";
import { RecordingDesk } from "./RecordingDesk";
import { Plans } from "./MeetingReview";
import { Analysis } from "./AnalysisDesk";
import "./workspace.css";

const transcript = [
  [0, "What would you like to get out of today’s meeting?"],
  [
    1,
    "I’d like to pay off my home loan sooner, but I also want to start investing. I keep putting that off.",
  ],
  [
    0,
    "After your usual expenses and mortgage repayments, how much could you put towards those goals?",
  ],
  [
    1,
    "About $1,500 a month. I’ve also got $20,000 in savings, but I want to keep that for emergencies.",
  ],
  [0, "What’s left on the loan, and do you know your current rate?"],
  [
    1,
    "About $420,000, with 23 years to go. The rate changed recently. I’ll send you the statement.",
  ],
  [
    0,
    "I’ll compare putting the full $1,500 towards the loan with putting $1,000 towards the loan and $500 into investments.",
  ],
  [
    1,
    "That’s what I want to see. I’d like to know how much interest I’d give up saving before I choose.",
  ],
];

const stages = ["Recording","Transcript","Analysis","Plans"];

export function Meetings(props) {
  const {client,meetingId,go,addMeeting,scoped} = props;
  const [adding,setAdding] = useState(false);
  const history = [...client.meetings].sort((a,b)=>b.day.localeCompare(a.day));
  const meeting = history.find(n=>n.id===meetingId);
  const add = <button className={meetingId?"btn":"btn primary"} onClick={()=>setAdding(true)}><Icon name="plus" size={15}/>Add meeting</button>;
  const back = () => go("meetings",client.id);
  return <>
    {!meetingId ? <ClientMeetingLog {...{client,history,go,add,scoped}}/> :
      meeting ? <>
        <button className="back-link" onClick={back}><Icon name="arrow" size={14}/>
          {scoped?"All case meetings":"All client meetings"}
        </button>
        <Meeting key={meeting.id} {...props} {...{meeting,history,add}}/>
      </> :
      <section className="panel"><Empty title="Meeting unavailable">
        <button className="link" onClick={back}>{scoped?"View case meetings":"View client meetings"}</button>
      </Empty></section>}
    {adding && <MeetingEditor client={client} cases={props.scoped ? undefined : client.cases}
      save={addMeeting} close={()=>setAdding(false)}/>}
  </>;
}

function Meeting({client,meeting,history,add,save,notify,createFile,go,initialView,onGuard,updateWorkspace,approveDraft,onSample}) {
  const owner = client.cases.find(c=>c.meeting_ids.includes(meeting.id));
  const sources = sortedFiles(client.plans.filter(f=>f.as_of && (!owner || owner.file_ids.includes(f.id))));
  const actuals = sources.filter(f=>f.kind==="Actual");
  const linked = sources.filter(f=>f.kind==="Plan" && f.meeting_id===meeting.id);
  const path = "/clients/"+encodeURIComponent(client.id)+"/meetings/"+encodeURIComponent(meeting.id);
  const audioUrl = meeting.audio_id ? "/api/clients/"+encodeURIComponent(client.id)+"/audio/"+meeting.audio_id : "";
  const memoryKey = "folio.meeting.tab."+JSON.stringify([client.id,meeting.id]);
  const [view,setView] = useState(()=>stages.find(s=>s.toLowerCase()===initialView) ||
    stages.find(s=>s===localStorage.getItem(memoryKey)) ||
    (meeting.transcript.length || meeting.body || meeting.client_question || meeting.goals.length || meeting.follow_up || meeting.analysis_summary || linked.length ? "Analysis":"Recording"));
  useEffect(()=>{
    localStorage.setItem(memoryKey,view);
    // A section shortcut selects the initial tab. Refresh should resume the latest tab.
    if(initialView && location.hash.split("?")[0].endsWith("/"+initialView)){
      const [route,query]=location.hash.split("?");
      window.history.replaceState(null,"",route.slice(0,route.lastIndexOf("/"))+(query?"?"+query:""));
    }
  },[memoryKey,view,initialView]);
  const [editing,setEditing]=useState(false), [creating,setCreating]=useState(false);
  const [choosing,setChoosing]=useState(false);
  const [busy,setBusy]=useState(""), [error,setError]=useState(""), [dirty,setDirty]=useState(false);
  const [buffer,setBuffer]=useState(null), [focus,setFocus]=useState(null);
  const [caps,setCaps]=useState({});
  const [actualId,setActualId]=useState(actuals[0]?.id || "");
  const actual = actuals.find(f=>f.id===actualId);
  const [base,setBase]=useState(actualId || sources[0]?.id || "");
  const source = sources.find(f=>f.id===base);
  const [result,setResult]=useState(null);
  const [retry,setRetry]=useState(0);
  const locked=Boolean(busy || dirty || buffer);
  useEffect(()=>{
    onGuard(locked);
    function warn(event){event.preventDefault();event.returnValue="";}
    if(locked) window.addEventListener("beforeunload",warn);
    return ()=>{onGuard(false);window.removeEventListener("beforeunload",warn);};
  },[locked,onGuard]);
  useEffect(()=>{
    let live=true;
    api(path+"/capabilities").then(data=>{if(live)setCaps(data);},()=>{if(live)setCaps({offline:true});});
    return ()=>{live=false;};
  },[path,retry]);
  useEffect(()=>{
    let live=true;
    api(path+"/analysis?actual_id="+encodeURIComponent(actualId)).then(data=>{
      if(live)setResult({actualId,revision:client.revision,data});
    },err=>{if(live)setResult({actualId,revision:client.revision,error:err.message});});
    return ()=>{live=false;};
  },[path,actualId,client.revision,retry]);
  const current = result?.actualId===actualId && result.revision===client.revision ? result : null;
  const review = current?.data?.revision===client.revision ? current.data : null;
  const issue = current?.error || (current && !review && "The meeting changed in another window. Reload to continue.");
  function navigate(name,turn=null) {
    if(locked){notify("Save or discard your current work first.");return;}
    setFocus(turn);setError("");setView(name);
  }
  async function run(label,fn) {
    if(busy)return;
    setBusy(label);setError("");
    try{await fn();}catch(e){setError(e.message);}finally{setBusy("");}
  }
  async function write(values){
    return save({...client,meetings:client.meetings.map(n=>n.id===meeting.id ? {...n,...values}:n)});
  }
  const shared={meeting,client,actual,actuals,sources,source,linked,review,owner,caps,path,audioUrl,notify,run,write,
    navigate,updateWorkspace,setDirty,setBuffer,busy,create:()=>setCreating(true),approveDraft,onSample,
    chooseActual:id=>{setActualId(id);setBase(id);},chooseSource:setBase,
    openFile:id=>go("file",client.id,id,"",owner?.id),
    compare:()=>{
      if (linked.length>2) return setChoosing(true);
      const pair = linked.length===2 ? [linked[1].id,linked[0].id] : comparisonPair(sources,linked[0]);
      go("compare",client.id,...pair,owner?.id);
    }};
  return <div className="meeting-work">
    <header className="mw-heading">
      <div><h1>{meeting.title}</h1><p>{shortDate(meeting.day)} · <button className="link" onClick={()=>go("overview",client.id)}>{client.name}</button>
        {owner && <span> · {owner.title}</span>}</p></div>
      <div className="actions">
        <label className="switch-meeting"><Icon name="list" size={16}/>History ({history.length})<Icon name="down" size={14}/>
          <select aria-label="Meeting history" value={meeting.id} disabled={locked} onChange={e=>go("meetings",client.id,e.target.value)}>
            {history.map(n=><option key={n.id} value={n.id}>{shortDate(n.day)} · {n.title}</option>)}
          </select>
        </label>
        <button className="btn" disabled={locked} onClick={()=>setEditing(true)}><Icon name="edit" size={15}/>Edit</button>
        <fieldset disabled={locked}>{add}</fieldset>
      </div>
    </header>
    <nav className="mw-nav" aria-label="Meeting sections">
      {stages.map((name,i)=><button key={name} aria-current={view===name?"page":undefined} onClick={()=>navigate(name)}>
        <Icon name={["mic","notes","list","growth"][i]} size={17}/>{name}
        {name==="Plans" && linked.length>0 && <small>{linked.length}</small>}
      </button>)}
    </nav>
    {busy && <p className="mw-message" role="status">{busy}</p>}
    {error && <p role="alert" className="error">{error}</p>}
    {issue && ["Analysis","Plans"].includes(view) && <p role="alert" className="error">{issue} <button className="link" onClick={()=>setRetry(v=>v+1)}>Retry</button></p>}
    {view==="Recording" && (import.meta.env.MODE === "demo" ?
      <section className="panel mw-section">
        <h2>Example recording</h2>
        <p>This separate fictional clip demonstrates playback. Open Transcript for the conversation in this meeting.</p>
        <audio controls preload="none" src="/api/examples/retirement-review.wav"/>
        <p>Recording, uploads and transcription are disabled in this preview.</p>
      </section> :
      <RecordingDesk {...shared} transcribed={data=>{setBuffer(data);setFocus(null);setView("Transcript");}}/>)}
    {view==="Transcript" && <TranscriptDesk {...shared} buffer={buffer} focus={focus} example={meeting.sample ? transcript : null}/>}
    {view==="Analysis" && <Analysis {...shared} edit={()=>locked?notify("Save your meeting notes first."):setEditing(true)}/>}
    <div hidden={view!=="Plans"}><Plans {...shared}/></div>
    {editing && <MeetingEditor client={client} initial={meeting} save={async(_,note)=>{await write(note);notify("Meeting saved.");}} close={()=>setEditing(false)}/>}
    {choosing && <CompareDialog files={linked} initialPair={previousPair(client.id,owner?.id,linked)}
      close={()=>setChoosing(false)} compare={(left,right)=>go("compare",client.id,left,right,owner?.id)}/>}
    {creating && <NewFile files={sources} kind={source ? "Plan" : "Actual"} initialSource={source} meeting={source ? meeting : undefined}
      cases={owner ? undefined : client.cases} create={(params,id)=>createFile(params,owner?.id || id)} close={()=>setCreating(false)}/>}
  </div>;
}

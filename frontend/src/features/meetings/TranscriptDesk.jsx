import React,{useEffect,useRef,useState} from "react";
import {Icon} from "../../shared/ui";
import {clock} from "./RecordingDesk";
import {roles,importTurns,jamieExample} from "./transcript";

export function TranscriptDesk({meeting,client,buffer,setBuffer,focus,example,audioUrl,run,busy,notify,navigate,write,setDirty}){
  const player=useRef(null), picker=useRef(null);
  const [query,setQuery]=useState(""), [speaker,setSpeaker]=useState("");
  const [text,setText]=useState(""), [importing,setImporting]=useState(false);
  const [selected,select]=useState(focus),[position,setPosition]=useState(null);
  const turns=buffer?.turns??meeting.transcript;
  const speakers=[...new Set(turns.map(t=>t.speaker))];
  const audioId=buffer?.audio_id??meeting.transcript_audio;
  const sample=example || (client.id==="retirement-outlook-demo" && meeting.id==="retirement-travel-review" ? jamieExample:null);
  const filtered=turns.map((t,i)=>({t,i})).filter(({t})=>(!speaker||speaker===t.speaker)&&t.text.toLowerCase().includes(query.trim().toLowerCase()));
  useEffect(()=>{
    if(focus)document.getElementById("turn-"+focus)?.scrollIntoView({block:"center"});
  },[focus]);
  useEffect(()=>{setDirty(!!text);return ()=>setDirty(false);},[text,setDirty]);
  function replace(list,source=buffer?.source||meeting.transcript_source||"Manual transcript",audio=audioId){
    setBuffer({turns:list,source,audio_id:audio});select(null);
  }
  function reset(){setText("");setImporting(false);setSpeaker("");setQuery("");}
  function load(raw){
    const items=importTurns(raw);
    replace(items,"Imported text",items.some(t=>t.start!=null)?meeting.audio_id:"");reset();
  }
  function update(i,patch){replace(turns.map((t,k)=>k===i?{...t,...patch}:t));}
  function add(){
    reset();replace([...turns,{speaker:"?",role:"Unassigned",text:""}]);
    requestAnimationFrame(()=>document.querySelector("#turn-"+(turns.length+1)+" textarea")?.focus());
  }
  async function store(){
    const transcript=turns.map(t=>({...t,speaker:t.speaker.trim(),text:t.text.trim()}));
    const unchanged=meeting.transcript.length===transcript.length && transcript.every((t,i)=>
      ["text","speaker","role","start","end"].every(key=>(t[key]??null)===(meeting.transcript[i][key]??null)));
    await write({transcript,transcript_audio:audioId,transcript_source:buffer.source,insights:unchanged?meeting.insights:null});
    setBuffer(null);reset();notify(meeting.insights && !unchanged?"Transcript saved. Review the summary and run analysis again.":"Transcript saved.");
  }
  const importingNow=importing||(!turns.length&&!buffer);
  const invalid=!turns.length||turns.some(t=>!t.text.trim()||!t.speaker.trim());
  return <section className="panel mw-section mw-transcript">
    <div className="mw-title"><div><h2>Meeting transcript</h2>
      <small>{turns.length ? (buffer?.source||meeting.transcript_source||"Transcript")+" · "+turns.length+" turns · "+speakers.length+" speakers" : "Import a conversation or transcribe saved audio."}</small></div>
      <div className="actions">
        {buffer ? <>
          <button className="btn" disabled={!!busy} onClick={()=>{setBuffer(null);reset();}}>Discard edits</button>
          <button className="btn primary" disabled={!!busy||invalid} onClick={()=>run("Saving transcript…",store)}>Save transcript</button>
        </> : !importingNow && <>
          <button className="btn" onClick={()=>setImporting(true)}>Import text</button>
          <button className="btn primary" onClick={()=>navigate("Analysis")}>View analysis <Icon name="arrow" size={14}/></button>
        </>}
      </div>
    </div>
    {audioUrl && <audio controls preload="metadata" ref={player} src={audioUrl} onTimeUpdate={e=>setPosition(e.target.currentTime)}/>}
    {importingNow ? <div className="mw-import">
      <label className="mw-field">Paste a transcript<textarea rows={6} value={text} onChange={e=>setText(e.target.value)}
        placeholder={"Adviser: When would you like to retire?\nClient: I’d like to retire at 65."}/></label>
      <div className="actions">
        <button className="btn primary" disabled={!text.trim()||!!busy} onClick={()=>run("Importing…",()=>load(text))}>Import turns</button>
        <input type="file" ref={picker} hidden accept=".txt,.srt,.vtt" onChange={e=>{
          const file=e.target.files[0];e.target.value="";
          if(file)run("Reading transcript…",async()=>{if(file.size>1500000)throw Error("Choose a smaller transcript.");load(await file.text());});
        }}/>
        <button className="btn" disabled={!!busy} onClick={()=>picker.current.click()}>Open TXT, SRT or VTT</button>
        {sample && <button className="link" onClick={()=>{
          replace(sample.map(([s,text])=>({text,speaker:["A","B","C"][s],role:["Adviser","Client","Other"][s]})),"Fictional example","");reset();
        }}>Load sample transcript</button>}
        {importing && <button className="link" onClick={reset}>Cancel</button>}
      </div>
      <p>One speaker per line. Imported text stays in preview until you save it.</p>
      {!importing && <button className="link" disabled={!!text} onClick={()=>navigate("Recording")}>{audioUrl?"Transcribe saved audio":"Record or import audio"} <Icon name="arrow" size={14}/></button>}
    </div> : <fieldset disabled={!!busy}>
      {buffer && <p className="mw-message">Unsaved preview · Check names and figures before saving. {meeting.analysis_summary && "Review the saved summary after any changes."}</p>}
      {buffer && meeting.insights && <p role="alert">Saving a changed transcript clears the linked analysis and proposed scenarios. Your summary, notes, follow-up and saved plans stay in place.</p>}
      <div className="mw-transcript-tools">
        <label className="searchbox"><Icon name="search" size={15}/><input type="search" aria-label="Search transcript" placeholder="Search transcript" value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <select aria-label="Filter by speaker" value={speaker} onChange={e=>setSpeaker(e.target.value)}>
          <option value="">All speakers</option>{speakers.map(s=><option key={s}>{s}</option>)}
        </select>
        <small>{filtered.length} of {turns.length} turns</small>
        <button className="link" disabled={turns.length>=4000} onClick={add}>+ Add turn</button>
      </div>
      <div className="mw-reader">
        <aside><h3>Speaker roles</h3><p>Set a role for all turns from a speaker.</p>
          {speakers.map(s=>{
            const choices=new Set(turns.filter(t=>t.speaker===s).map(t=>t.role));
            return <label key={s} className="mw-field">Speaker {s}
              <select value={choices.size===1?[...choices][0]:""} onChange={e=>replace(turns.map(t=>t.speaker===s?{...t,role:e.target.value}:t))}>
                {choices.size>1 && <option value="" disabled>Mixed roles</option>}
                {roles.map(r=><option key={r}>{r}</option>)}
              </select></label>;
          })}
          {turns.some(t=>t.role==="Unassigned") && <p>Unassigned turns are excluded from analysis.</p>}
        </aside>
        <div className="mw-lines">
          {!filtered.length && <p>No matching turns. <button className="link" onClick={reset}>Clear filters</button></p>}
          {filtered.map(({t,i})=><div id={"turn-"+(i+1)} key={i} className={"mw-turn "+(selected===i+1||(audioId&&position!=null&&t.start!=null&&position>=t.start&&position<t.end)?"mw-current":"")}>
            <div className="mw-speaker"><small>#{i+1}</small>
              <input aria-label={"Turn "+(i+1)+" speaker"} maxLength={80} value={t.speaker} onChange={e=>{setSpeaker("");update(i,{speaker:e.target.value});}}/>
              <select aria-label={"Turn "+(i+1)+" role"} value={t.role} onChange={e=>update(i,{role:e.target.value})}>
                {roles.map(r=><option key={r}>{r}</option>)}</select>
              {t.start!=null && (audioId && audioUrl ? <button className="link" onClick={()=>{player.current.currentTime=t.start;player.current.play().catch(()=>notify("Audio playback unavailable."));}}>{clock(t.start)}</button> : <small>{clock(t.start)}</small>)}
              <button className="link" aria-label={"Remove turn "+(i+1)} onClick={()=>{setSpeaker("");replace(turns.filter((_,j)=>j!==i));}}>Remove</button>
            </div>
            <textarea aria-label={"Turn "+(i+1)+" text"} rows={1} maxLength={8000} value={t.text} onFocus={()=>select(i+1)}
              onChange={e=>{setQuery("");update(i,{text:e.target.value});}}/>
          </div>)}
        </div>
      </div>
    </fieldset>}
  </section>;
}

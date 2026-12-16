import React,{useState,useEffect,useRef} from "react";
import { api } from "../../shared/api";
import { Icon } from "../../shared/ui";
import { Microphone, preferredMic, openMicrophone, microphoneError } from "./Microphone";

const maxBytes=50*1024*1024;
export const clock=s=>Math.floor(s/60)+":"+String(Math.floor(s%60)).padStart(2,"0");

export function RecordingDesk({meeting,client,audioUrl,path,caps,run,write,notify,navigate,busy,setDirty,transcribed}){
  const recorder=useRef(null), upload=useRef(null), fileInput=useRef(null), mounted=useRef(true);
  const [state,setState]=useState("idle"),[elapsed,setElapsed]=useState(0);
  const [pending,setPending]=useState(null), [preview,setPreview]=useState("");
  const [count,setCount]=useState(()=>{
    if (!meeting.audio_id || meeting.transcript_audio !== meeting.audio_id) return 2;
    const speakers = new Set(meeting.transcript.map(t=>t.speaker).filter(s=>s && s!=="?"));
    return Math.min(8,speakers.size || 2);
  });
  const [message,setMessage]=useState(""),[confirm,setConfirm]=useState(false);
  const [device,setDevice]=useState(preferredMic);
  const [activeMic,setActiveMic]=useState("");
  const live=state!=="idle";
  useEffect(()=>{mounted.current=true;return ()=>{
    mounted.current=false;
    const mic=recorder.current;
    if(mic){mic.onstop=null;if(mic.state!=="inactive")mic.stop();mic.stream.getTracks().forEach(t=>t.stop());}
  };},[]);
  useEffect(()=>{setDirty(Boolean(live||pending));return ()=>setDirty(false);},[live,pending,setDirty]);
  useEffect(()=>{
    if(state!=="recording")return;
    const tick=setInterval(()=>setElapsed(t=>t+1),1000);
    return ()=>clearInterval(tick);
  },[state]);
  useEffect(()=>{
    if(!pending){setPreview("");return;}
    const url=URL.createObjectURL(pending);setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[pending]);
  function stage(file){
    if(!file)return;
    setMessage("");setConfirm(false);
    if(!file.size || file.size>maxBytes){setMessage("Use a non-empty recording up to 50 MB.");return;}
    if(!/\.(mp3|m4a|wav|aac|webm|ogg|flac)$/i.test(file.name)){setMessage("Choose a supported audio file.");return;}
    upload.current=null;setPending(file);
  }
  async function start(){
    if(live||pending)return;
    setMessage("");setElapsed(0);setState("connecting");setActiveMic("");
    let stream;
    try{
      if(!window.MediaRecorder)throw Error();
      stream=await openMicrophone(device);
      if(!mounted.current){stream.getTracks().forEach(t=>t.stop());return;}
      const track=stream.getAudioTracks()[0];
      setActiveMic(track.label || "Microphone");
      const mimeType=["audio/webm;codecs=opus","audio/mp4","audio/ogg;codecs=opus"].find(t=>MediaRecorder.isTypeSupported(t));
      if(!mimeType)throw Error();
      const mic=new MediaRecorder(stream,{mimeType,audioBitsPerSecond:64000});
      recorder.current=mic;
      const chunks=[];let size=0,full=false,disconnected=false;
      track.onended=()=>{
        disconnected=true;
        if(mic.state!=="inactive")mic.stop();
      };
      mic.ondataavailable=event=>{
        if(size+event.data.size<=maxBytes){chunks.push(event.data);size+=event.data.size;}
        else full=true;
        if((full||size>maxBytes-256000)&&mic.state!=="inactive"){full=true;mic.stop();}
      };
      mic.onstop=()=>{
        stream.getTracks().forEach(t=>t.stop());
        recorder.current=null;
        if(!mounted.current)return;
        setState("idle");
        const ext=mimeType.includes("mp4")?"m4a":mimeType.includes("ogg")?"ogg":"webm";
        stage(new File(chunks,"Meeting-"+meeting.day+"."+ext,{type:mimeType}));
        if(full)setMessage("Recording stopped at the size limit. Check the ending before saving.");
        if(disconnected)setMessage(size?"Microphone disconnected. Check the partial recording before saving.":"Microphone disconnected. No audio was captured.");
      };
      mic.start(1000);setState("recording");
    }catch(err){
      stream?.getTracks().forEach(t=>t.stop());setState("idle");
      setMessage(microphoneError(err));
    }
  }
  function attach(){
    run("Saving recording locally…",async()=>{
      if(!upload.current)upload.current=await api("/clients/"+encodeURIComponent(client.id)+"/audio","POST",pending);
      await write({audio_id:upload.current.audio_id,filename:pending.name,
        ...(meeting.transcript_audio ? {transcript:[],transcript_audio:"",transcript_source:"",analysis_summary:"",insights:null} : {})});
      setCount(2);setPending(null);setConfirm(false);setMessage("");notify("Recording saved.");
    });
  }
  const ready=!!audioUrl && !pending && !live;
  return <div className="mw-columns">
    <section className="panel mw-section">
      <div className="mw-title"><h2>{pending?"Review recording":live?"Microphone":audioUrl?"Saved recording":"Record a conversation"}</h2>
        <small><Icon name="lock" size={14}/>Local audio</small></div>
      {!live && (pending||audioUrl) && <div className="mw-player">
        <strong>{pending?.name||meeting.filename||"Meeting recording"}</strong>
        {pending && <small>{(pending.size/1048576).toFixed(2)} MB · Not saved</small>}
        <audio key={pending ? preview : audioUrl} controls preload="metadata" src={(pending?preview:audioUrl)||undefined}/>
        {pending && <>
          {audioUrl && <label className="mw-check"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/>
            Replace the saved audio{meeting.transcript_audio?" and clear its transcript, summary and linked analysis":""}. Saved plans are unchanged.</label>}
          <div className="actions">
            <button className="btn primary" disabled={!!busy || (!!audioUrl&&!confirm)} onClick={attach}>Save recording</button>
            <a className="btn" href={preview} download={pending.name}>Download</a>
            <button className="link" disabled={!!busy} onClick={()=>{setPending(null);setMessage("");}}>Discard</button>
          </div></>}
      </div>}
      {!pending && <fieldset disabled={!!busy}>
        {!live && <Microphone id={device} change={id=>{setDevice(id);setMessage("");}}/>}
        {!ready && <div className="mw-recorder"><span className={state==="recording"?"mic-live":""}><Icon name="mic" size={29}/></span>
        <b>{clock(live?elapsed:0)}</b><small>{live?({recording:"Recording",paused:"Paused",connecting:"Requesting microphone access…"}[state]):"Confirm everyone agrees before recording."}</small>
        {live && activeMic && <small>{activeMic}</small>}
        </div>}
        {live ? <div className="actions mw-center">
          <button disabled={state==="connecting"} className="btn" onClick={()=>{
            if(state==="recording"){recorder.current.pause();setState("paused");}
            else {recorder.current.resume();setState("recording");}
          }}>{state==="paused"?"Resume":"Pause"}</button>
          <button disabled={state==="connecting"} className="btn primary" onClick={()=>recorder.current.stop()}>Stop recording</button>
        </div> : <>
          <div className="actions mw-center">
            <button className={"btn"+(!ready?" primary":"")} onClick={start}><Icon name="mic" size={16}/>{ready?"Record replacement":"Start recording"}</button>
            <button className="btn" onClick={()=>fileInput.current.click()}><Icon name="upload" size={16}/>Import audio</button>
          </div>
          <input hidden type="file" ref={fileInput} accept="audio/*,.m4a" onChange={e=>{stage(e.target.files[0]);e.target.value="";}}/>
          <div className="mw-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy)stage(e.dataTransfer.files[0]);}}>
            Drop audio here · Up to 50 MB<small>MP3, M4A, WAV, AAC, OGG, FLAC or WebM</small>
          </div>
          {client.id==="retirement-outlook-demo" && meeting.id==="retirement-travel-review" && !audioUrl &&
            <button className="link mw-example" onClick={()=>run("Loading example…",async()=>{
              const response=await fetch("/api/examples/retirement-review.wav");
              if(!response.ok)throw Error("Sample recording unavailable. Import an audio file instead.");
              stage(new File([await response.blob()],"Fictional retirement review.wav",{type:"audio/wav"}));
              setCount(3);
            })}>Try sample recording · 3 speakers</button>}
        </>}
      </fieldset>}
      {message && <p className="error" role="alert">{message}</p>}
    </section>
    <section className="panel mw-section">
      <h2>Local transcription</h2>
      <p>English audio stays on this computer. Labels A, B and C identify possible speakers. Overlapping speech may need correction.</p>
      <label className="mw-field">Expected speakers
        <select value={count} disabled={!!busy} onChange={e=>setCount(Number(e.target.value))}>{Array.from({length:8},(_,i)=><option key={i}>{i+1}</option>)}</select>
      </label>
      {caps.speech===false && <p>Run setup-speech.ps1 to install local speech models, or import text in Transcript.</p>}
      {caps.offline && <p>Could not check model availability.</p>}
      <button className="btn primary" disabled={!ready||!!busy||caps.speech===false} onClick={()=>run("Transcribing locally… Keep this meeting open.",async()=>{
        const data=await api(path+"/transcribe","POST",{audio_id:meeting.audio_id,speaker_count:count});
        transcribed(data);
      })}>{meeting.transcript.length?"Transcribe again":"Transcribe locally"}<Icon name="arrow" size={15}/></button>
      <p>{ready ? "Review the new text before replacing any saved transcript." : "Save a recording to enable transcription."}</p>
      <button className="link" disabled={!!busy||live||!!pending} onClick={()=>navigate("Transcript")}>{meeting.transcript.length?"Open saved transcript":"Import a transcript instead"}</button>
    </section>
  </div>;
}

import React, {useCallback, useEffect, useRef, useState} from "react";

const key = "folio.microphone";
export const preferredMic = () => localStorage.getItem(key) || "";

export function openMicrophone(id) {
  if (!navigator.mediaDevices?.getUserMedia) throw Error("Microphone unavailable");
  return navigator.mediaDevices.getUserMedia({audio:id ? {deviceId:{exact:id}} : true});
}

export function microphoneError(error) {
  switch (error.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Allow microphone access in your browser’s site settings, then try again.";
    case "OverconstrainedError":
    case "NotFoundError":
      return "Microphone not found. Reconnect it or select another input.";
    case "NotReadableError":
      return "Could not open this microphone. Close other recording apps or choose another input.";
    default:
      return "Microphone unavailable. Check browser permissions or import an audio file.";
  }
}

export function Microphone({id, change}) {
  const [devices,setDevices]=useState(null);
  const [error,setError]=useState("");
  const [testing,setTesting]=useState(false);
  const meter=useRef(null);
  const current=useRef(null);
  const sequence=useRef(0);
  const refresh=useCallback(async()=>{
    const stamp=++sequence.current;
    try {
      const inputs=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==="audioinput" && d.deviceId);
      if(stamp===sequence.current)setDevices(inputs);
    } catch {
      if(stamp===sequence.current)setDevices([]);
    }
  },[]);

  function release(){
    const test=current.current;
    current.current=null;
    if(!test)return;
    clearTimeout(test.timeout);
    cancelAnimationFrame(test.frame);
    test.stream?.getTracks().forEach(t=>t.stop());
    test.context?.close().catch(()=>{});
  }
  function stop(){
    release();
    setTesting(false);
  }

  useEffect(()=>{
    refresh();
    const media=navigator.mediaDevices;
    media?.addEventListener?.("devicechange",refresh);
    return ()=>{
      sequence.current++;
      media?.removeEventListener?.("devicechange",refresh);
      release();
    };
  },[refresh]);

  const options=devices?.filter(d=>d.deviceId!=="default") || [];
  const unknown=id && !options.some(d=>d.deviceId===id);
  const labelled=devices?.some(d=>d.label);
  const defaultName=devices?.find(d=>d.deviceId==="default")?.label || "System default";

  async function check(){
    if(current.current){stop();return;}
    const test={};
    current.current=test;
    setError("");setTesting(true);
    try {
      const stream=await openMicrophone(id);
      if(current.current!==test){stream.getTracks().forEach(t=>t.stop());return;}
      test.stream=stream;
      refresh();
      stream.getAudioTracks()[0].onended=()=>{
        if(current.current===test){stop();setError("Microphone disconnected. Choose another input.");}
      };
      const context=test.context=new AudioContext();
      const analyser=context.createAnalyser();
      analyser.fftSize=1024;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples=new Float32Array(analyser.fftSize);
      function measure(){
        if(current.current!==test)return;
        analyser.getFloatTimeDomainData(samples);
        let energy=0;
        for(const sample of samples)energy+=sample*sample;
        const db=10*Math.log10(energy/samples.length || 1e-9);
        if(meter.current)meter.current.value=Math.max(0,Math.min(1,(db+60)/60));
        test.frame=requestAnimationFrame(measure);
      }
      test.timeout=setTimeout(stop,10000);
      await context.resume();
      measure();
    } catch(err) {
      if(current.current===test){stop();setError(microphoneError(err));refresh();}
    }
  }

  function choose(value){
    stop();setError("");
    localStorage.setItem(key,value);
    change(value);
  }
  return <div className="mw-input-device">
    <div className="mw-input-row">
      <label className="mw-field">Microphone
        <select value={id} title={options.find(d=>d.deviceId===id)?.label} onChange={e=>choose(e.target.value)} onFocus={refresh}>
          <option value="">{defaultName}</option>
          {unknown && <option value={id} disabled>{labelled?"Selected microphone unavailable":"Previously selected microphone"}</option>}
          {options.map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label || "Microphone "+(i+1)}</option>)}
        </select>
      </label>
      <button type="button" className="btn" onClick={check}>{testing?"Stop test":"Test mic"}</button>
    </div>
    {testing && <div className="mw-input-test">
      <meter ref={meter} aria-label="Microphone input level" min="0" max="1" defaultValue="0"/>
      <small>Speak to check the level. The test stops after 10 seconds and saves no audio.</small>
    </div>}
    {error ? <p className="error" role="alert">{error}</p> :
      unknown && labelled ? <small role="alert">Reconnect the selected microphone or choose another input.</small> :
      devices && !labelled && !testing && <small>Use Test mic and allow access to see device names.</small>}
  </div>;
}

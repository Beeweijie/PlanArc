import React, { useState } from "react";
import { Field, Icon, Modal } from "../../shared/ui";
import { shortDate, today } from "../../shared/format";
import { api } from "../../shared/api";
import { caseStatuses as statuses, dependentPlans, itemIds } from "./cases";
import { CaseDestination } from "./CaseDestination";
import "./cases.css";

const icons = {Recording:"mic", Meeting:"meeting", Plan:"growth", Actual:"wallet"};
const caseTime = new Intl.DateTimeFormat("en-AU", {
  day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
});

export function CaseTimestamp({value}) {
  if (!value) return <span>Not recorded</span>;
  const instant = new Date(value);
  const stamp = caseTime.format(instant);
  return <time dateTime={value} title={stamp}>
    <span className="case-created-full">{stamp}</span>
    <span className="case-created-short">{instant.toLocaleDateString("en-AU",{day:"numeric",month:"short",year:"numeric"})}</span>
  </time>;
}

function ItemLabel({item}) {
  return <>
    <Icon name={icons[item.type]} size={18}/>
    <span><b>{item.title}</b>
      <small>{[item.type, item.date && shortDate(item.date), item.filename && item.filename !== item.title && item.filename,
        item.type === "Actual" && item.owners.length > 1 && "Shared"].filter(Boolean).join(" · ")}</small>
    </span>
  </>;
}

export function CaseDialog({dialog, cases, active, items, close, saveCase, addMeeting, clientId, openCase}) {
  const {mode, item} = dialog;
  const editing=mode==="edit" ? active : null;
  const [details, setDetails] = useState({
    title: editing?.title || "", objective: editing ? undefined : "", status: editing?.status || statuses[0],
    adviser: editing?.adviser || "",
  });
  const destinations = cases.filter(c=>!item?.owners.some(owner=>owner.id===c.id));
  const [target, setTarget] = useState(mode === "assign" || mode === "move" ?
    dialog.destination ?? destinations[0]?.id ?? "" : active?.id || "");
  const dependants = mode === "move" || mode === "remove" || (mode === "assign" && !item.owners.length)
    ? dependentPlans(items, item, active) : [];
  const [includePlans, setIncludePlans] = useState(false);
  const [selected, setSelected] = useState(item ? [item] : []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recording, setRecording] = useState(null);
  const [day, setDay] = useState(today());
  const [uploaded, setUploaded] = useState(null);
  const isNew = !target && mode !== "recording";
  const canSelect = mode === "add" || mode === "create";
  const available = items.filter(i => !i.owners.length ||
    (i.type === "Actual" && !i.owners.some(c => c.id === active?.id)));
  const title = {create:"New case", edit:"Edit case", assign:"Add to case", move:"Move to case", add:"Add existing items",
    remove:"Remove from case?", recording:"Add recording"}[mode];
  const field = key => ({value: details[key], onChange:e => setDetails({...details, [key]:e.target.value})});

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (mode === "recording") {
        if (recording.size > 50*1024*1024) throw Error("Choose a recording up to 50 MB.");
        const audio = uploaded || await api("/clients/" + clientId + "/audio", "POST", recording);
        setUploaded(audio);
        await addMeeting(clientId, {title:details.title.trim(), id:audio.audio_id, day,
          filename:recording.name, audio_id:audio.audio_id}, {stay:true, caseId:target});
      } else {
        const createdId = await saveCase(target, {...itemIds(includePlans ? [...selected, ...dependants] : selected), remove:mode === "remove",
          move_from:mode==="move" ? active.id : undefined,
          details: isNew || mode === "edit" ? details : undefined});
        if (mode === "create" && createdId) openCase(createdId);
      }
      close();
    } catch (ex) { setError(ex.message); }
    finally { setBusy(false); }
  }

  return <Modal title={title} wide={canSelect} onClose={() => !busy && close()}>
    <form onSubmit={submit}>
      <fieldset className="case-form" disabled={busy}>
        {item && !canSelect && <div className="case-label"><ItemLabel item={item}/></div>}
        {mode === "remove" && <p>This keeps the original record in the client’s files. Items with no remaining case appear in Unassigned.</p>}
        {mode === "move" && <p>Moving from {active.title}. Source files and saved versions stay intact.</p>}
        {!!dependants.length && <div className="case-related">
          <label><input type="checkbox" checked={includePlans} onChange={e => setIncludePlans(e.target.checked)}/>
            Include related plans ({dependants.length})</label>
          <p>{dependants.map(plan => plan.title).join(" · ")}</p>
        </div>}
        {(mode === "assign" || mode === "move") && destinations.length > 0 && <Field label="Destination case">
          <select value={target} onChange={e => setTarget(e.target.value)}>
            {destinations.map(c => <option value={c.id} key={c.id}>{c.title}</option>)}
            <option value="">Create a new case…</option>
          </select>
        </Field>}
        {mode === "recording" && <>
          {!active && <CaseDestination cases={cases} value={target} change={setTarget}/>}
          <Field label="Recording"><input type="file" required accept="audio/*,.m4a,.wav,.mp3" onChange={e=>{
            const file = e.target.files[0];
            setRecording(file);
            setUploaded(null);
            if (file) setDetails({...details,title:file.name.replace(/\.[^.]+$/, "").slice(0,160)});
          }}/></Field>
          <Field label="Meeting title"><input required pattern=".*\S.*" maxLength={160} {...field("title")}/></Field>
          <Field label="Meeting date"><input type="date" required value={day} onChange={e => setDay(e.target.value)}/></Field>
          <p>The recording will have its own meeting for notes and transcription.</p>
        </>}
        {(isNew || mode === "edit") && <>
          <Field label="Case title"><input required pattern=".*\S.*" maxLength={120} placeholder="e.g. Retirement planning" {...field("title")}/></Field>
          {isNew && <Field label="Case summary"><textarea rows={2} maxLength={1200} {...field("objective")}/></Field>}
          <Field label="Case adviser" hint="Leave blank to use the client’s assigned adviser."><input maxLength={120} {...field("adviser")}/></Field>
          <Field label="Status"><select {...field("status")}>{statuses.map(s => <option key={s}>{s}</option>)}</select></Field>
        </>}
        {canSelect && available.length > 0 && <div>
          <h3>{mode === "create" ? "Include existing items (optional)" : "Available items"}</h3>
          <p>Actuals can be shared. Recordings stay with their meetings.</p>
          <div className="case-picker">
            {available.map(i => <label key={i.key}>
              <input type="checkbox" checked={selected.some(other=>other.key === i.key)} onChange={e=>setSelected(e.target.checked ?
                [...selected,i] : selected.filter(other=>other.key !== i.key))}/>
              <span className="case-label"><ItemLabel item={i}/></span>
              {!!i.owners.length && <small>Also in {i.owners.map(c=>c.title).join(", ")}</small>}
            </label>)}
          </div>
        </div>}
        {!canSelect && item?.type === "Recording" && <p>The meeting, notes and transcript stay with this recording.</p>}
        {mode === "add" && !available.length && <p>There are no unassigned items or other actuals for this client.</p>}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button className="btn" type="button" disabled={busy} onClick={close}>Cancel</button>
        <button className="btn primary" disabled={busy || (mode === "add" && !selected.length)}>
          {busy ? "Saving…" : mode==="move" ? isNew?"Create case and move":"Move to case" : isNew ? "Create case" : mode === "edit" ? "Save changes" :
            mode === "remove" ? "Remove from case" : mode === "recording" ? "Save recording" : "Add to case"}
        </button>
      </div>
    </form>
  </Modal>;
}

import React, { useRef, useState } from "react";
import { api } from "../../shared/api";
import { Field, Modal } from "../../shared/ui";
import { today, uid } from "../../shared/format";
import { ClientSearchFields, defaultDirectoryView } from "../clients/ClientSearchFields";
import { CaseDestination } from "../clients/CaseDestination";
import { usePagedResults } from "../../shared/usePagedResults";
import { SpendingGoals, goalError } from "../planning/SpendingGoals";

function ClientPicker({ choose }) {
  const [fields, setFields] = useState(defaultDirectoryView.fields);
  const [page, setPage] = useState(1);
  const size = 5;
  const params = new URLSearchParams({...fields, page, size});
  const {data, error, retry} = usePagedResults("/directory?" + params);
  return <div className="meeting-client-picker">
    <h3>Choose a client</h3>
    <ClientSearchFields fields={fields} change={next=>{setFields(next);setPage(1);}} />
    {error ? <p role="alert">{error} <button type="button" className="link" onClick={retry}>Retry</button></p>
      : !data ? <p role="status">Finding clients…</p>
      : !data.total ? <p>No matching clients. Try fewer details.</p>
      : <>
        <div className="meeting-client-results">
          {data.items.map(person=><button type="button" key={person.id} onClick={()=>choose(person)}>
            <b>{person.name}</b><small>{[person.phone, person.email].filter(Boolean).join(" · ") || "Client ID " + person.id}</small>
          </button>)}
        </div>
        {data.total>size && <div className="meeting-picker-pages">
          <button type="button" className="link" disabled={data.page===1} onClick={()=>setPage(data.page-1)}>Previous clients</button>
          <span>{data.page} of {Math.ceil(data.total/size)}</span>
          <button type="button" className="link" disabled={data.page*size>=data.total} onClick={()=>setPage(data.page+1)}>Next clients</button>
        </div>}
      </>}
  </div>;
}

export function MeetingEditor({client, initial, save, close, cases}) {
  const [caseId, setCaseId] = useState();
  const [owner, setOwner] = useState(client || null);
  const [editor, setEditor] = useState(()=>initial || ({
    id: uid(), title:"", day:today(), body:"", filename:"", audio_id:"", sample:false, speakers:["Adviser","Client"],
  }));
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const uploaded = useRef(null);
  const saving = useRef(false);
  function update(key,value) { setEditor(current=>({...current,[key]:value})); }
  async function submit(event) {
    event.preventDefault();
    if (!owner || saving.current) return;
    if (!editor.title.trim()) {setError("Enter a meeting title.");return;}
    const invalid = goalError(editor.goals);
    if (invalid) {setError(invalid);return;}
    saving.current=true;
    setBusy(true);
    setError("");
    try {
      const {audio, ...note} = editor;
      note.title = note.title.trim();
      if (audio) {
        if (audio.size>50*1024*1024) throw Error("Choose an audio file under 50 MB.");
        if (uploaded.current?.file!==audio || uploaded.current.clientId!==owner.id) {
          const response = await api("/clients/"+encodeURIComponent(owner.id)+"/audio","POST",audio);
          uploaded.current = {file:audio,clientId:owner.id,id:response.audio_id};
        }
        if (note.audio_id!==uploaded.current.id) {
          note.transcript=[]; note.transcript_audio=""; note.transcript_source="";
        }
        note.audio_id=uploaded.current.id;
        note.filename=audio.name;
      }
      if(note.insights && note.follow_up!==initial?.follow_up)note.insights={...note.insights,follow_up_turns:[]};
      await save(owner.id,note,{caseId});
      close();
    } catch (ex) { setError(ex.message); }
    finally { saving.current=false; setBusy(false); }
  }
  return <Modal title={initial ? "Edit meeting" : "Add meeting"} onClose={()=>{if (!saving.current) close();}} wide>
    <form onSubmit={submit} className="meeting-editor">
      <fieldset disabled={busy}>
        {owner ? <div className="meeting-owner"><div><small>Client</small><strong>{owner.name}</strong>
          {(owner.phone || owner.email) && <small>{owner.phone || owner.email}</small>}</div>
          {!client && <button type="button" className="link" onClick={()=>setOwner(null)}>Change client</button>}
        </div> : <ClientPicker choose={setOwner} />}
        <div className="form-grid meeting-fields">
          <CaseDestination cases={cases} value={caseId} change={setCaseId}/>
          <Field label="Meeting title">
            <input
              required
              maxLength={160}
              value={editor.title}
              onChange={(e) => update("title", e.target.value)}
            />
          </Field>
          <Field label="Meeting date">
            <input
              required
              type="date"
              value={editor.day}
              onChange={(e) => update("day", e.target.value)}
            />
          </Field>
          {!initial && <Field label="Recording" span hint="Optional · Up to 50 MB. To record live, save this meeting and open Recording.">
            <input type="file" accept="audio/*,.m4a" onChange={e=>update("audio",e.target.files[0])}/>
          </Field>}
          {editor.sample &&
            editor.speakers.map((v, i) => (
              <Field key={i} label={"Speaker " + (i + 1)}>
                <input
                  required
                  value={v}
                  onChange={(e) =>
                    update(
                      "speakers",
                      editor.speakers.map((s, j) =>
                        j === i ? e.target.value : s,
                      ),
                    )
                  }
                />
              </Field>
            ))}
          <Field label="Adviser notes" span>
            <textarea
              rows={3}
              value={editor.body}
              onChange={(e) => update("body", e.target.value)}
            />
          </Field>
          <Field label="Follow-up and figures to confirm" span>
            <textarea rows={2} maxLength={1200} value={editor.follow_up || ""} onChange={e => update("follow_up", e.target.value)}/>
          </Field>
        </div>
        <section className="meeting-goals">
          <h3>Client objectives</h3>
          <div className="form-grid">
          <Field label="Client’s question" span>
            <textarea rows={2} maxLength={1200} value={editor.client_question || ""}
              onChange={e => update("client_question", e.target.value)}/>
          </Field>
          <Field label="Requested retirement age">
            <input type="number" min="0" max="120" step="1" value={editor.retirement_age ?? ""}
              onChange={e=>update("retirement_age",e.target.value === "" ? null : e.target.value)}/>
          </Field>
          </div>
          <h3>Extra retirement spending</h3>
          <p>Optional · Enter annual amounts in today’s AUD. Year 1 begins at retirement.</p>
          <SpendingGoals goals={editor.goals} change={goals=>update("goals",goals)}/>
        </section>
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="dialog-actions">
        <button className="btn" type="button" disabled={busy} onClick={close}>Cancel</button>
        <button className="btn primary" disabled={busy || !owner}>{busy ? "Saving…" : "Save meeting"}</button>
      </div>
    </form>
  </Modal>;
}

import React, { useEffect, useState } from "react";
import { Icon } from "../../shared/ui";
import { shortDate } from "../../shared/format";
import { CaseTimestamp } from "./AdviceCases";
import { comparisonPair, previousPair } from "../files/fileSelection";
import { nextCaseStep } from "./cases";
import { CaseComparison } from "./CaseComparison.jsx";
import { useCaseWriting } from "./CaseWriting";
import "./case-overview.css";

function StepEditor({steps, index, save, close, onGuard}) {
  const step = steps[index];
  const [text, setText] = useState(step?.text || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = text !== (step?.text || "");
  useEffect(() => {
    onGuard(dirty || busy);
    return () => onGuard(false);
  }, [dirty, busy, onGuard]);
  async function submit(remove = false) {
    if (busy) return;
    setBusy(true);
    try {
      const next = [...steps];
      if (remove) next.splice(index, 1);
      else if (step) next[index] = {...step, text:text.trim()};
      else next.push({text:text.trim(),done:false});
      await save({next_steps:next});
      close();
    } catch (e) { setError(e.message); setBusy(false); }
  }
  return <form className="follow-editor" onSubmit={e => {e.preventDefault(); submit();}}>
    <input aria-label="Follow-up" maxLength={400} placeholder="Add a follow-up…" autoFocus value={text}
      disabled={busy} onChange={e => setText(e.target.value)} onKeyDown={e => {if (e.key === "Escape") close();}}/>
    {step && <button type="button" className="link step-remove" disabled={busy} onClick={() => submit(true)}>Remove</button>}
    <button type="button" className="link" disabled={busy} onClick={close}>Cancel</button>
    <button className="btn primary" disabled={busy || !text.trim()}>Save</button>
    {error && <p role="alert" className="error">{error}</p>}
  </form>;
}

function CaseFollowUps({followUps, steps: savedSteps, completed: savedCompleted, save, notes, editing, setEditing, onGuard}) {
  const [pending, setPending] = useState(null);
  const busy = pending !== null;
  const steps = pending?.next_steps ?? savedSteps;
  const completed = pending?.completed_follow_ups ?? savedCompleted;
  const [error, setError] = useState("");
  const tasks = [
    ...followUps.map(meeting => ({meeting, text:meeting.follow_up, done:completed.includes(meeting.id)})),
    ...steps.map((step,index) => ({...step, index})),
  ].sort((a,b) => Number(a.done) - Number(b.done));
  const remaining = tasks.filter(task => !task.done).length;
  const edit = index => <StepEditor key={index} {...{steps, index, save, onGuard}} close={() => setEditing(null)}/>;
  async function change(values) {
    if (busy) return;
    setError("");
    setPending(values);
    try { await save(values); }
    catch (e) { setError(e.message); }
    finally { setPending(null); }
  }
  return <section className="case-steps" id="case-follow-ups" aria-label="Case follow-ups">
    <div className="work-heading">
      <h2>Follow-ups <small>{remaining} open</small></h2>
      <button className="link" disabled={busy || editing !== null} onClick={() => setEditing(steps.length)}>
        <Icon name="plus" size={15}/>Add follow-up
      </button>
    </div>
    {editing === steps.length && edit(steps.length)}
    {!steps.length && !followUps.length && editing === null && <p className="no-steps">No follow-ups yet.</p>}
    <div className="step-list">
      {tasks.map(({meeting, index, text, done}) => {
        if (!meeting && editing === index) return edit(index);
        const toggle = () => change(meeting ? {
          completed_follow_ups:done ? completed.filter(id => id !== meeting.id) : [...completed,meeting.id],
        } : {
          next_steps:steps.map((s,i) => i === index ? {...s,done:!s.done} : s),
        });
        return <div className="step-row" key={meeting ? "meeting:" + meeting.id : index}>
          <input type="checkbox" aria-label={text} checked={done} disabled={busy || editing !== null}
            onChange={toggle}/>
          <button title={meeting ? "Open meeting · " + meeting.title : "Edit follow-up"}
            disabled={busy || editing !== null} onClick={() => meeting ? notes(meeting) : setEditing(index)}>
            <span>{text}</span><Icon name={meeting ? "meeting" : "edit"} size={15}/>
          </button>
        </div>;
      })}
    </div>
    {error && <p role="alert" className="error">{error}</p>}
  </section>;
}

export function CaseOverview({active, client, go, show, saveCase, caseFlush, decisions, actual, lastMeeting, openMeeting, children, onGuard}) {
  const writing = useCaseWriting(active, saveCase, caseFlush);
  const [editing, setEditing] = useState(null);
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState("");
  const adviser = active.adviser || client.assigned_adviser;
  const notes = m => go("meetings",client.id,m.id,"analysis");
  const save = values => saveCase(active.id,values);
  const {next_steps:steps = [], completed_follow_ups:completed = []} = active;
  const followUps = client.meetings.filter(m => m.follow_up?.trim()).sort((a,b) => b.day.localeCompare(a.day));
  const remaining = steps.filter(s => !s.done).length + followUps.filter(m => !completed.includes(m.id)).length;
  const plans = client.plans.filter(f => f.kind === "Plan").length;
  const canCompare = plans > 0 && client.plans.length > 1;
  const pair = previousPair(client.id, active.id, client.plans);
  const compared = client.plans.some(file => file.kind === "Plan" && pair?.includes(file.id));
  const decided = client.choices.length > 0;
  const isClosed = active.status === "Completed";
  const [prompt, action, target] = nextCaseStep({
    status:active.status, hasMeeting:client.meetings.length > 0, actual, plans,
    compared, decided, remaining,
  });
  function compare() {
    // Two Actuals can be compared, but a decision requires at least one Plan.
    go("compare", client.id, ...(compared ? pair : comparisonPair(client.plans)));
  }
  function proceed() {
    if (target === "records") return go("file",client.id,actual.id,"records");
    if (target === "compare") return compare();
    if (target === "decisions") return go(target);
    show(target);
  }
  async function finish() {
    setCompleting(true);
    setError("");
    try {
      if (await caseFlush.current()) await save({details:{title:active.title, status:"Completed"}});
    } catch (e) { setError(e.message); }
    finally { setCompleting(false); }
  }
  if (decisions) return <div className="case-workspace case-decisions">
    <div className="case-next">
      <div><h2>{isClosed ? "Case completed" : decided ? "Decision recorded" : "Decisions"}</h2>
        <p>{remaining ? remaining + " open follow-up" + (remaining === 1 ? "" : "s") :
          decided || isClosed ? "No outstanding follow-ups." : canCompare ? "Record the client’s choice in Compare."
            : "Add a plan and a second file to compare before recording a decision."}</p>
      </div>
      <div className="actions">
        <button className="link" onClick={()=>go("overview",client.id,"","",active.id)}>Case overview</button>
        {canCompare && <button className={decided ? "btn" : "btn primary"}
          onClick={compare}>{decided ? "Review comparison" : "Compare files"}</button>}
        {!canCompare && !decided && !isClosed && <button className="btn primary" onClick={()=>go("file")}>Open financial files</button>}
        {!isClosed && decided && !remaining && <button className="btn primary" disabled={completing || editing !== null}
          onClick={finish}>{completing ? "Completing…" : "Mark case complete"}</button>}
      </div>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {writing.warning}
    <section className="panel case-recommendations">
      <div className="work-heading">
        <h2><label htmlFor="case-recommendation">Recommendations <Icon name="edit" size={14}/></label></h2>
        {writing.feedback}
      </div>
      <textarea rows={2} id="case-recommendation" maxLength={4000} placeholder="Add a recommendation…"
        {...writing.field("recommendation")}/>
    </section>
    <div className="panel"><CaseFollowUps {...{followUps, steps, completed, save, notes, editing, setEditing, onGuard}}/></div>
  </div>;
  return <div className="case-workspace">
    <header className="case-meta">
      <dl className="case-byline">
        <div><dt>Created</dt><dd><CaseTimestamp value={active.created_at}/></dd></div>
        <div><dt>Last updated</dt><dd><CaseTimestamp value={active.updated_at}/></dd></div>
        <div><dt>Adviser</dt><dd>{adviser || "Unassigned"}</dd></div>
        <div><dt>Last meeting</dt><dd>{lastMeeting ?
          <button className="link" title={lastMeeting.title} onClick={() => openMeeting(lastMeeting)}>
            {shortDate(lastMeeting.day)} <Icon name="arrow" size={14}/>
          </button> : "None yet"}</dd></div>
      </dl>
      <div className="actions">
        <button className="link" onClick={() => show("edit")}>Edit case</button>
        <button className="link" onClick={() => show("add")}>Add existing</button>
      </div>
    </header>
    <div className="case-next">
      <div><h2>{prompt}</h2>
        <button className="link" onClick={()=>go("decisions")}>
          {remaining} open follow-up{remaining === 1 ? "" : "s"} · {client.choices.length} decision{client.choices.length === 1 ? "" : "s"}
        </button>
      </div>
      <div className="actions">
        {target === "meeting" && <button className="btn" onClick={()=>show("actual")}>Add Actual</button>}
        <button className="btn primary" onClick={proceed}>{action}<Icon name="arrow" size={15}/></button>
      </div>
    </div>
    {writing.warning}
    <div className="case-work-pair">
      <section className="case-summary">
        <div className="work-heading">
          <h2><label htmlFor="case-summary">Case summary <Icon name="edit" size={14}/></label></h2>
          {writing.feedback}
        </div>
        <textarea id="case-summary" rows={1} maxLength={1200} placeholder="Add a short case summary…"
          {...writing.field("objective")}/>
      </section>
      <section className="case-notepad">
        <h2><label htmlFor="adviser-notes">Adviser notes</label><small><Icon name="lock" size={13}/>Internal</small></h2>
        <textarea id="adviser-notes" rows={3} maxLength={12000}
          placeholder="Add notes, details to confirm or a reminder for the next meeting…" {...writing.field("adviser_notes")}/>
      </section>
    </div>
    {children}
    <CaseComparison {...{client, go}} caseId={active.id}/>
  </div>;
}

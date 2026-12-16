import React, { useState } from "react";
import { Field, Modal } from "../../shared/ui";
import { money, shortDate, today, uid } from "../../shared/format";

import { comparisonPair } from "./fileSelection";
import "./lineage.css";
import { CaseDestination, usePlanDestination } from "../clients/CaseDestination";

export function fileWorth(file, position) {
  return position &&
    !position.incomplete_assets &&
    !position.incomplete_debt &&
    file.records.some((r) =>
      [
        "Cash",
        "Property",
        "Super",
        "Investments",
        "Loan",
        "Other asset",
      ].includes(r.kind),
    )
    ? money(position.worth)
    : "—";
}

export function NewFile({ files, kind, initialSource, meeting, close, create, cases, fixedSource = false }) {
  const [caseId, setCaseId] = useState();
  const [draft, setDraft] = useState(() => ({
    id: uid(),
    name: meeting ? (meeting.goals?.[0]?.name || meeting.title).slice(0, 90) :
      initialSource && (!kind || kind === initialSource.kind)
        ? initialSource.name.slice(0, 78) + (initialSource.kind === "Plan" ? " variation" : " copy")
        : "",
    kind: kind || initialSource.kind,
    as_of: kind === "Plan" && initialSource?.as_of ? initialSource.as_of : today(),
    source_id: initialSource?.id || "",
  }));
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const destination = draft.kind === "Actual" && cases?.find(c => c.id === caseId);
  const sources = destination ? files.filter(f => destination.file_ids.includes(f.id)) : files;
  const source = sources.find(f => f.id === draft.source_id);
  const fromFile = draft.kind === "Plan" && source;
  const planCase = usePlanDestination(cases, fromFile?.id);
  const variation = draft.kind === "Plan" && source?.kind === "Plan";
  const [changes, setChanges] = useState({});
  function update(field, value) {
    setDraft((old) => ({ ...old, [field]: value }));
  }
  async function submit(e) {
    e.preventDefault();
    if (busy || planCase.required || !draft.name.trim()) return;
    setBusy(true);
    setError("");
    try {
      await create({
        ...draft,
        ...(draft.kind === "Plan" ? changes : {}),
        name: draft.name.trim(),
        source_id: source?.id || null,
        source_version: source?.version ?? null,
        meeting_id: meeting?.id ?? null,
      }, fromFile ? planCase.id : caseId);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        variation ? "Create variation" : kind
          ? kind === "Actual"
            ? "New actual snapshot"
            : "New plan"
          : "Copy financial file"
      }
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field
            label={draft.kind === "Actual" ? "Snapshot name" : "Plan name"}
            span
          >
            <input
              required
              maxLength={90}
              value={draft.name}
              placeholder={
                draft.kind === "Actual"
                  ? "e.g. December financial review"
                  : "e.g. Mortgage repayment plan"
              }
              onChange={(e) => update("name", e.target.value)}
            />
          </Field>
          {!kind && (
            <Field label="File type">
              <select
                value={draft.kind}
                onChange={(e) => update("kind", e.target.value)}
              >
                <option>Plan</option>
                <option>Actual</option>
              </select>
            </Field>
          )}
          {!fixedSource && <Field
            label={draft.kind === "Actual" ? "As at date" : "Plan start date"}
            span={!!kind}
          >
            <input
              required
              type="date"
              readOnly={variation}
              value={draft.as_of}
              onChange={(e) => update("as_of", e.target.value)}
            />
          </Field>}
          {fixedSource ? <div className="span source-note">Based on <b>{source.name} · v{source.version}</b> · {shortDate(source.as_of)}</div> :
          <Field label="Starting figures" span>
            <select
              value={draft.source_id}
              required={Boolean(meeting)}
              onChange={(e) => {
                setChanges({});
                if (draft.kind === "Plan") setCaseId(undefined);
                const source = files.find(f => f.id === e.target.value);
                setDraft(old => ({...old, source_id:source?.id || "",
                  as_of:old.kind === "Plan" && source?.as_of ? source.as_of : old.as_of}));
              }}
            >
              <option value="">{meeting ? "Choose a saved file" : "Start with a blank file"}</option>
              {sources.map((f) => (
                <option value={f.id} key={f.id}>
                  {f.name} · {f.kind} v{f.version} · {shortDate(f.as_of)}
                </option>
              ))}
            </select>
          </Field>}
          {fromFile ? planCase.field || (cases?.length > 0 && <div className="span source-note">Destination · Unassigned</div>) :
            <CaseDestination cases={cases} value={caseId} change={id => {
              setCaseId(id);
              const next = cases.find(c => c.id === id);
              if (source && next && !next.file_ids.includes(source.id)) update("source_id", "");
            }}/>}
          {draft.kind === "Plan" && source && [
            ["annual_target", "Base annual budget (AUD)", "To confirm"],
            ["annual_super_draw", "Annual Super withdrawal (AUD)", "As needed"],
          ].map(([key,label,placeholder]) => <Field key={key} label={label}>
            <input type="number" min="0" max="100000000000000" step="0.01" placeholder={placeholder}
              value={(key in changes ? changes[key] : source.planning.retirement[key]) ?? ""}
              onChange={e => setChanges({...changes, [key]:e.target.value || null})}/>
          </Field>)}
        </div>
        <p className="form-hint">
          {variation ? "All other values stay as saved in " + source.name + " v" + source.version + ". Changes here only affect the new plan."
            : draft.kind === "Actual"
            ? draft.source_id
              ? "Check the copied figures against the client’s balances on the snapshot date."
              : "Record the client’s balances, income and expenses as at this date."
            : draft.source_id
              ? "This plan copies the opening figures and assumptions. Review them at the new file date."
              : "Enter this plan’s opening balances, then set its repayment and investment assumptions."}
        </p>
        {meeting && variation && <p className="form-hint">Linked to {meeting.title}. The parent plan’s goals and retirement age carry over.</p>}
        {meeting && !variation && <p className="form-hint">Linked to <b>{meeting.title}</b>. This plan includes the meeting’s recorded goals and retirement age.</p>}
        {meeting && !variation && meeting.day !== draft.as_of && <p className="form-hint">This meeting is dated {shortDate(meeting.day)}.
          {" "}Review the copied goal amounts at {shortDate(draft.as_of)} prices in Plan overview.</p>}
        {!variation && draft.source_id &&
          sources.find((f) => f.id === draft.source_id)?.events?.length > 0 && (
            <p className="form-hint">
              Posted movements carry over as evidence. Scheduled entries carry
              over when they are still future-dated in both plans. Review
              movements that fall between file dates against the copied
              balances.
            </p>
          )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy || planCase.required}>
            {busy ? "Creating…" : "Create and open"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function CompareDialog({files,current,compare,close,initialPair}) {
  const [first,second]=initialPair || comparisonPair(files,current);
  const [left,setLeft]=useState(first);
  const [right,setRight]=useState(second);
  return (
    <Modal title="Compare financial files" onClose={close}>
      <div className="form-grid">
        {[
          [left, setLeft, "Left file"],
          [right, setRight, "Right file"],
        ].map(([value, set, label]) => (
          <Field label={label} key={label} span>
            <select value={value} onChange={(e) => set(e.target.value)}>
              {files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} · {f.kind} · {shortDate(f.as_of)}
                </option>
              ))}
            </select>
          </Field>
        ))}
      </div>
      {left === right && (
        <p className="form-hint">Choose two different files to compare.</p>
      )}
      <div className="dialog-actions">
        <button className="btn" onClick={close}>
          Cancel
        </button>
        <button
          className="btn primary"
          disabled={!left || !right || left === right}
          onClick={() => compare(left, right)}
        >
          Open comparison
        </button>
      </div>
    </Modal>
  );
}

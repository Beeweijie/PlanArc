import {usePlanDestination} from "../clients/CaseDestination";
import React, { useEffect, useRef, useState } from "react";
import { useFilePreview } from "../planning/useFilePreview";
import { goalError } from "../planning/SpendingGoals";
import { comparisonBasis } from "../planning/priceBasis";
import { chartProjection, previewOnly, savedChartMode } from "../planning/chartProjection";
import { CompareInputs } from "./CompareInputs";
import { DecisionSummary } from "../clients/DecisionSummary";
import { Field, Icon, Modal } from "../../shared/ui";
import { shortDate, today, uid } from "../../shared/format";
import { comparisonPair, matchesDecision, previousPair, rememberPair, sortedFiles } from "../files/fileSelection";
import { CompareResults } from "./CompareResults";
import "./compare.css";

const blank = (name) => ({
  id: uid(),
  name,
  mortgage: 0,
  invest: 0,
  years: 1,
  version: 0,
  loan_id: null,
  kind: "Plan",
  as_of: today(),
  records: [],
  events: [],
  planning: {tax:{}, retirement:{income_sources:[], funding_accounts:[], pension_status:"Pending"}},
});
function loadDrafts(c, storageKey) {
  try {
    const drafts =
      JSON.parse(sessionStorage.getItem(storageKey)) || {};
    for (const draft of Object.values(drafts)) {
      draft.planning ??= c.plans.find(p => p.id === draft.id)?.planning ?? blank("").planning;
      if (!Array.isArray(draft.records)) {
        const source = c.plans.find((p) => p.id === draft.id);
        draft.records = structuredClone(source?.records ?? c.records);
        draft.as_of = source?.as_of ?? today();
        draft.kind = source?.kind ?? "Plan";
      }
    }
    return drafts;
  } catch {
    return {};
  }
}

export function Compare({
  client,
  caseId,
  go,
  savePlan,
  notify,
  choose,
  onGuard,
  selectedIds,
  selectPair,
}) {
  const [copyDialog, setCopyDialog] = useState(null);
  const [reviewChoice,setReviewChoice] = useState(null);
  const [priceAssumption,setPriceAssumption] = useState(null);
  const [chartMode,setChartMode] = useState(savedChartMode);
  const release = import.meta.env.VITE_DEMO_RELEASE;
  const storageKey = "folio.drafts." + (release ? release + "." : "") + client.id + (caseId ? ".case." + caseId : "");
  const [drafts, setDrafts] = useState(() => loadDrafts(client, storageKey));
  const replacedFiles = useRef(new Map());
  const candidates = selectedIds || previousPair(client.id, caseId, [...client.plans, ...Object.values(drafts)])
    || comparisonPair(client.plans);
  const known = new Set([...client.plans.map(p => p.id), ...Object.keys(drafts)]);
  const left = selectedIds ? candidates[0] : candidates[0] || [...known][0];
  const right = selectedIds ? candidates[1] : candidates[1] || [...known].find(id => id !== left);
  const sides = [known.has(left) ? left : "", known.has(right) && right !== left ? right : ""];
  const [first, second] = sides;
  useEffect(() => {
    rememberPair(client.id, caseId, [first, second]);
  }, [client.id, caseId, first, second]);
  const [editing, setEditing] = useState(() => sides.find(id => drafts[id] && client.plans.some(f => f.id === id)) || null),
    [ask, setAsk] = useState(null),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(drafts));
    } catch {
      notify("Browser draft storage is full or unavailable. Save this file before reloading.");
    }
  }, [drafts, storageKey]);
  useEffect(() => {
    onGuard(Boolean(editing));
    return () => onGuard(false);
  }, [editing]);
  const saved = Object.fromEntries(client.plans.map((p) => [p.id, p]));
  const all = { ...saved, ...drafts };
  const files = sides.map(id => all[id]);
  const pairKey = files.map(f => f ? f.id + "/" + f.as_of : "").sort().join("|");
  const annualRate = chartMode === "base" && files[0]?.as_of !== files[1]?.as_of && priceAssumption?.key === pairKey ? priceAssumption.rate : "";
  const testingZero = previewOnly(files, chartMode);
  const setAnnualRate = rate => setPriceAssumption({key:pairKey,rate});
  const issues = files.map(file => goalError(file?.planning?.retirement?.goals));
  const leftProjection = useFilePreview(issues[0] ? null : chartProjection(files[0],chartMode), client, true);
  const rightProjection = useFilePreview(issues[1] ? null : chartProjection(files[1],chartMode), client, true);
  const previews = [leftProjection, rightProjection].map((p,i) => issues[i] ? {...p,error:issues[i],inputError:true} : p);
  function select(side, id) {
    selectPair(sides.map((v, i) => (i === side ? id : v)));
  }
  function change(p, key, val) {
    setDrafts((old) => ({ ...old, [p.id]: { ...p, [key]: val } }));
  }
  function newPlan(side, from) {
    const p = from
      ? {
          ...structuredClone(from),
          id: uid(),
          copied_from: saved[from.id] ? from.id : from.copied_from || null,
          copied_version: saved[from.id]?.version ?? from.copied_version ?? null,
          kind: "Plan",
          as_of: from.as_of || today(),
          version: 0,
          name: from.name.slice(0,85) + " copy",
        }
      : blank("New plan");
    const retirement = p.planning.retirement;
    if (from?.kind !== "Plan" && client.date_of_birth) retirement.date_of_birth = client.date_of_birth;
    if (from?.kind !== "Plan" && retirement.retirement_age == null && !retirement.retirement_date)
      retirement.retirement_age = client.expected_retirement_age ?? null;
    replacedFiles.current.set(p.id, sides[side]);
    setDrafts((old) => ({ ...old, [p.id]: p }));
    select(side, p.id);
  }
  function clearDraft(id) {
    replacedFiles.current.delete(id);
    setDrafts((old) => {
      const next = { ...old };
      delete next[id];
      return next;
    });
  }
  const planCase = usePlanDestination(caseId ? undefined : client.cases,
    ask?.action === "save" && !saved[ask.p.id] && ask.p.kind === "Plan" ? ask.p.copied_from :
    ask?.action === "choose" && ask.p.kind === "Actual" ? ask.p.id : null);
  function dismiss() {
    setAsk(null);
    setError("");
    setReason("");
  }
  async function confirm() {
    setBusy(true);
    setError("");
    try {
      const p = ask.p;
      if (ask.action === "save") {
        const invalidGoal = goalError(p.planning?.retirement?.goals);
        if (invalidGoal) throw Error(invalidGoal);
        if (!p.as_of) throw Error("Enter the file date in File & strategy.");
        if (
          !p.name.trim() ||
          p.mortgage === "" ||
          p.invest === "" ||
          !(p.years >= 1 && p.years <= 30) ||
          Number(p.mortgage) < 0 ||
          Number(p.invest) < 0
        )
          throw Error(
            "Enter a plan name, non-negative amounts and a valid horizon.",
          );
        if (saved[p.id] && Number(saved[p.id].version) !== Number(p.version))
          throw Error(
            "This plan version has changed. Cancel this edit and reopen the saved version.",
          );
        const updated = {
          ...p,
          mortgage: Number(p.mortgage),
          invest: Number(p.invest),
          version: saved[p.id]?.version || 0,
        };
        await savePlan(updated, planCase.id);
        clearDraft(p.id);
        setEditing(null);
        notify(p.kind === "Actual" ? "Actual snapshot saved." : "Plan saved.");
      } else {
        if (testingZero) throw Error("Return to the saved inflation assumptions before recording a decision.");
        if (!reason.trim()) throw Error("Record why the client chose this plan.");
        if (annualRate !== "" && !comparisonBasis(files,annualRate)) throw Error("Enter an inflation rate above −100% and up to 100%, or clear it.");
        await choose(p.id, reason.trim(), ask.compared?.id, annualRate === "" ? null : annualRate, p.kind === "Actual", planCase.id);
        notify("Client selection recorded.");
      }
      dismiss();
    } catch (ex) {
      setError(ex.message);
    } finally {
      setBusy(false);
    }
  }
  const latest = client.choices.at(-1);
  const readyToChoose = !testingZero && !editing && previews.every(p=>!p.updating&&!p.error&&p.result) && sides.every(id => saved[id] && !drafts[id]);
  const chosenSide = readyToChoose ? files.findIndex((file,i) =>
    matchesDecision(latest, file, files[1-i], annualRate)) : -1;
  if (caseId && !known.size) return (
    <section className="panel reading">
      <h2>Start with a financial file</h2>
      <p>Add the client’s current position or bring an existing file into this case before comparing options.</p>
      <button className="btn primary" onClick={() => go("file")}>Open financial files</button>
    </section>
  );
  return (
    <div className="compare-workspace">
      {caseId && chosenSide !== -1 &&
        <div className="case-next" role="status">
          <div><h2>Decision recorded</h2><p>{client.cases.find(item=>item.id===caseId)?.status === "Completed"
            ? "This case is complete. You can review the saved comparison."
            : "Review follow-ups before closing this case."}</p></div>
          <div className="actions">
            <button className="link" onClick={()=>go("overview",client.id,"","",caseId)}>Case overview</button>
            <button className="btn primary" onClick={()=>go("decisions")}>Review decision and follow-ups</button>
          </div>
        </div>}
      <div className="page-heading">
        <div>
          <h1>Compare files</h1>
          <p>{client.name} · AUD · Right − left</p>
        </div>
        <button
          className="btn"
          disabled={Boolean(editing)}
          onClick={() => selectPair([sides[1], sides[0]])}
        >
          <Icon name="swap" />
          Swap sides
        </button>
      </div>
      <div className="compare-pickers" aria-label="Comparison controls">
        {sides.map((id, i) => {
          const p = files[i],
            label = i ? "Right file" : "Left file";
          return (
            <section className="panel compare-picker" key={i}>
              <label className="field">
                <span className={"cmp-side-label side-" + i}>{label}</span>
                <select
                  aria-label={label}
                  value={id}
                  disabled={Boolean(editing)}
                  onChange={(e) => select(i, e.target.value)}
                >
                  <option value="">Choose a file</option>
                  {sortedFiles(Object.values(all))
                    .filter((f) => f.id !== sides[1 - i] || f.id === id)
                    .map((f) => (
                      <option value={f.id} key={f.id}>
                        {f.name} · {f.kind}{f.version > 0 && " v" + f.version} · {shortDate(f.as_of)}
                        {drafts[f.id] ? " · Draft" : ""}
                      </option>
                    ))}
                </select>
              </label>
              {p?.copied_version && p.copied_from === sides[1-i] && p.copied_version !== files[1-i]?.version &&
                <small className="file-newer">Based on v{p.copied_version}. Comparing with v{files[1-i]?.version}.</small>}
              <div className="compare-picker-actions">
                <button
                  className="link"
                  disabled={Boolean(editing)}
                  onClick={() => newPlan(i)}
                >
                  <Icon name="plus" size={14} />
                  New {i ? "right" : "left"} plan
                </button>
                <button className="link" disabled={Boolean(editing) || !client.plans.length}
                  onClick={() => setCopyDialog({side:i, source:saved[id] ? id : sortedFiles(client.plans)[0].id})}>
                  Copy saved file…
                </button>
                {p && (
                  <button
                    className="link"
                    disabled={Boolean(editing)}
                    onClick={() => newPlan(1 - i, p)}
                  >
                    <Icon name="copy" size={14} />
                    {p.kind === "Actual" ? "Create plan on " : "Copy to "}
                    {i ? "left" : "right"}
                  </button>
                )}
                {i === chosenSide && <button className="link" onClick={() => setReviewChoice(latest)}>View client summary</button>}
                {i !== chosenSide && p?.kind === "Plan" && readyToChoose &&
                  <button className="link" onClick={() => setAsk({action:"choose",p,compared:saved[sides[1-i]]})}>Record decision</button>}
                {i !== chosenSide && p?.kind === "Actual" && readyToChoose && saved[sides[1-i]].kind === "Plan" &&
                  <button className="link" onClick={() => setAsk({action:"choose",p,compared:saved[sides[1-i]]})}>Keep current strategy</button>}
              </div>
              {p && drafts[id] && <div className="cmp-draft">
                <Field label={p.kind==="Plan"?"Plan name":"Snapshot name"}>
                  <input maxLength={90} value={p.name} onChange={e=>change(p,"name",e.target.value)}/>
                </Field>
                <div className="cmp-buttons">
                  <button className="btn" onClick={()=>{
                    const previous = replacedFiles.current.get(id);
                    clearDraft(id);
                    if(editing===id)setEditing(null);
                    if(!saved[id])select(i,all[previous]&&previous!==sides[1-i]?previous:"");
                  }}>Discard draft</button>
                  <button className="btn primary" disabled={busy||Boolean(issues[i])||Boolean(editing&&editing!==id)}
                    onClick={()=>setAsk({action:"save",p})}>Save {p.kind==="Actual"?"Actual":"plan"}</button>
                </div>
                <small>Save to continue editing in Financial files.</small>
              </div>}
            </section>
          );
        })}
      </div>
      {files.every(Boolean)?<>
        {testingZero && <div className="cmp-toolbar cmp-preview-only" role="status">
          <span>0% inflation preview. Restore the saved assumptions to record a decision.</span>
          <button className="btn" onClick={()=>setChartMode(savedChartMode)}>Use saved inflation</button>
        </div>}
        <CompareInputs files={files}/>
        <CompareResults clientId={client.id} {...{caseId,files,previews,drafts,chartMode,setChartMode,annualRate,setAnnualRate}}/>
      </>:
        <section className="panel cmp-empty"><h2>Comparison results</h2><p>Choose a file on each side, or copy a file to compare a new plan.</p></section>}
      {reviewChoice && <Modal title="Client summary" wide onClose={() => setReviewChoice(null)}>
        <DecisionSummary client={client} choice={reviewChoice}/>
        <button className="btn primary" onClick={()=>window.print()}>Print client summary</button>
      </Modal>}
      {copyDialog && <Modal title={"Copy saved file to the " + (copyDialog.side ? "right" : "left")} onClose={() => setCopyDialog(null)}>
        <Field label="Source file"><select value={copyDialog.source} onChange={e => setCopyDialog({...copyDialog, source:e.target.value})}>
          {sortedFiles(client.plans).map(f => <option key={f.id} value={f.id}>{f.name} · {f.kind} · {shortDate(f.as_of)}</option>)}
        </select></Field>
        <p className="form-hint">Create an independent plan draft with this file’s date, records and assumptions.</p>
        <div className="dialog-actions"><button className="btn" onClick={() => setCopyDialog(null)}>Cancel</button>
          <button className="btn primary" onClick={() => { newPlan(copyDialog.side,saved[copyDialog.source]); setCopyDialog(null); }}>Create draft copy</button></div>
      </Modal>}
      {ask && (
        <Modal
          title={
            ask.action === "save"
              ? ask.p.kind === "Actual"
                ? "Save this actual snapshot?"
                : "Save this plan?"
              : "Record the client’s selection"
          }
          onClose={() => { if (!busy) dismiss(); }}
        >
          <p className="dialog-lead">
            {ask.action === "save"
              ? "Save the current inputs for "
              : "Keep a snapshot of "}
            <strong>{ask.p.name}</strong>
            {ask.action === "save"
              ? ". Each file is saved separately."
              : " and the comparison with " + (ask.compared?.name || "the baseline") + " for the next meeting."}
          </p>
          {ask.action === "choose" && ask.p.kind === "Actual" && <p>The current strategy will be saved as a separate Plan linked to this Actual.</p>}
          {ask.action==="choose" && files.some(f=>f.planning?.retirement?.annual_target!=null) &&
            <p className="form-hint">Saved annual inflation · {[ask.p,ask.compared].map(f=>{
              const rate=f.planning?.retirement?.inflation_pct;
              return f.name+" "+(rate==null?"pending":Number(rate)+"%");
            }).join(" · ")}. The summary shows budgets at file-date prices.</p>}
          {planCase.field}
          {ask.action === "choose" && (
            <Field label="Decision notes" hint="This reason appears on the client summary.">
              <textarea
                required maxLength={4000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="What did the client decide?"
              />
            </Field>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <button className="btn" disabled={busy} onClick={dismiss}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy || planCase.required || (ask.action === "choose" && !reason.trim())} onClick={confirm}>
              {ask.action === "save" ? "Confirm save" : "Confirm selection"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

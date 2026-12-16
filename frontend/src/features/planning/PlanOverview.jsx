import React, { useEffect, useState } from "react";
import { money, shortDate } from "../../shared/format";
import { BudgetEditor, goalDescription, goalError } from "./SpendingGoals";
import { ChartPrices, YearFunding } from "./YearFunding";
import { chartProjection, previewOnly, savedChartMode } from "./chartProjection";
import { useFilePreview } from "./useFilePreview";
import { Changes, UpdateBaseline, filePath, useVersionData } from "../files/VersionReview";
import { AssetAllocation, PlanPosition } from "../files/FinancialReports";
import { sortedFiles } from "../files/fileSelection";

function StrategyChanges({file, source}) {
  const settings = file.planning.retirement;
  const base = source?.planning.retirement;
  const amount = v => v == null ? "Pending" : money(v);
  const changes = [];
  for (const [label, current, previous] of [
    ["Base annual retirement budget", settings.annual_target, base?.annual_target],
    ["Annual Super withdrawal", settings.annual_super_draw, base?.annual_super_draw],
    ["Extra mortgage repayment per month", file.mortgage, source?.mortgage],
    ["Investment contribution per month", file.invest, source?.invest],
  ]) {
    if (source ? Number(current) !== Number(previous) || (current == null) !== (previous == null) : Number(current) > 0)
      changes.push(label + " · " + (source ? amount(previous) + " → " : "") + amount(current));
  }
  const originalGoals = new Map((base?.goals || []).map(g => [g.id,g]));
  if (source && (settings.retirement_age !== base?.retirement_age || settings.retirement_date !== base?.retirement_date))
    changes.push("Retirement starts · " + (settings.retirement_date ? shortDate(settings.retirement_date) :
      settings.retirement_age != null ? "Age " + settings.retirement_age : "To confirm"));
  for (const goal of settings.goals || []) {
    const old = originalGoals.get(goal.id);
    if (!old || old.name !== goal.name || Number(old.annual_amount) !== Number(goal.annual_amount) ||
      Number(old.start_year) !== Number(goal.start_year) || Number(old.duration) !== Number(goal.duration))
      changes.push(goal.name + " · " + goalDescription(goal));
    originalGoals.delete(goal.id);
  }
  for (const goal of originalGoals.values()) changes.push(goal.name + " · Removed from plan");
  return <section className="strategy-changes"><h3>{source ? "Budget changes from " + source.name : "Strategy allocations"}</h3>
    {source && file.copied_version && source.version !== file.copied_version && <small>Compared with source v{source.version}. Copied from v{file.copied_version}.</small>}
    {changes.length ? <ul>{changes.map((change,i) => <li key={i}>{change}</li>)}</ul>
      : <p>{source ? "The base budget, spending goals and monthly allocations match the source." : "No additional spending or monthly allocations recorded."}</p>}
  </section>;
}

export function PlanOverview({file, client, prefs, totals, savePlan, notify, openCompare, navigateSection, onGuard, updateWorkspace, caseQuery}) {
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const shown = draft || file;
  const settings = shown.planning.retirement;
  const invalid = goalError(settings.goals);
  const [chartMode,setChartMode]=useState(savedChartMode);
  const preview = useFilePreview(invalid ? null : chartProjection(shown,chartMode), client);
  const report = preview.result?.planning?.retirement;
  const [review, setReview] = useState(false);
  const parent = client.plans.find(p => p.id === file.copied_from);
  const actual = client.plans.find(p => p.id === file.root_actual_id);
  const newer = parent && file.copied_version && parent.version > file.copied_version;
  const candidates = [
    ...(parent && (newer || !file.copied_version) ? [parent] : []),
    ...sortedFiles(client.plans.filter(p => p.kind === "Actual" && p.id !== file.copied_from)),
  ];
  const baseline = useVersionData(file.copied_version ? filePath(client,file) + "/lineage" + caseQuery : null, file.version);
  const source = baseline.data?.source || (parent?.version === file.copied_version ? parent : null);
  const meeting = client.meetings.find(m => m.id === file.meeting_id);
  useEffect(() => {
    onGuard(Boolean(draft));
    return () => onGuard(false);
  }, [draft, onGuard]);
  async function save() {
    if (busy || invalid) return;
    setBusy(true); setError("");
    try { await savePlan(draft); setDraft(null); notify("Plan saved."); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  const firstYearPrices = report?.rows?.[0]?.spending_price_factor || 1;
  return <div className="advice-overview">
    <section className="panel plan-context"><div><h2>{file.copied_from ? "Based on " + (source?.name || parent?.name || "saved file") : "Independent plan"}
      {file.copied_version && " · v" + file.copied_version}</h2>
      {file.root_actual_id && file.root_actual_id !== file.copied_from && <p>Original Actual · {actual?.name || "Saved snapshot"}{file.root_actual_version && " v" + file.root_actual_version}</p>}
      {newer && <p className="file-newer">Source v{parent.version} is available. This plan still uses v{file.copied_version}.</p>}
      {file.copied_from && (!file.copied_version || (baseline.data && !source)) && <p>The original source version is unavailable.</p>}
      {meeting && <p>Meeting · {meeting.title}</p>}
      {baseline.error && <p role="alert">{baseline.error}</p>}
    </div><div className="actions">
      {candidates.length > 0 && <button className="btn" disabled={!!draft} onClick={() => setReview(true)}>{newer ? "Review changes" : "Update baseline"}</button>}
      <button className="btn primary" disabled={Boolean(draft) || client.plans.length < 2} onClick={openCompare}>Compare files</button>
    </div></section>
    {review && <UpdateBaseline {...{client,file,candidates,caseQuery,updateWorkspace,notify}} close={() => setReview(false)}/>}
    {file.records.filter(r=>r.kind==="Super" && r.details.super_review).map(r=>{
      const review=r.details.super_review;
      return <details key={r.id} className="panel overview-details"><summary>Super review · {review.fund} · {review.option}</summary>
        <p>{review.reason}</p><p>{review.cash_pct}% Cash · {review.order} · Investment costs on {money(review.amount)} in year 1 · {money(review.cost)}</p>
        <button disabled={!!draft} className="link" onClick={()=>navigateSection("super")}>Review Super options</button></details>;
    })}
    {file.meeting_basis && <details className="panel overview-details"><summary>Meeting evidence · reviewed draft</summary>
      <p>{file.meeting_basis.summary}</p>{file.meeting_basis.quotes.map((q,i)=><blockquote key={i}>{q}</blockquote>)}
      {file.meeting_basis.follow_up && <p>Follow-up · {file.meeting_basis.follow_up}</p>}</details>}
    {!invalid && (!draft && source && baseline.data?.overrides.length ?
      <details className="strategy-changes" open={baseline.data.overrides.length <= 3}>
        <summary>Changes from {source.name} v{source.version} ({baseline.data.overrides.length})</summary>
        <Changes rows={baseline.data.overrides}/>
      </details> : <StrategyChanges file={shown} source={source}/>)}
    <div className="plan-overview-grid">
      <section className="panel advice-figure">
        <BudgetEditor file={shown} disabled={busy} change={planning => {setDraft({...shown,planning});setError("");}}/>
        {settings.annual_super_draw != null && report?.first_year && <p className="draw-note">
          Year 1 at file prices · Super withdrawn {money(report.first_year.super_draw / firstYearPrices)} · Unspent cash {money(report.rows[0].cash_carried / firstYearPrices)}
          {report.first_year.gap > 0 && " · Shortfall " + money(report.first_year.gap / firstYearPrices)}
        </p>}
        {(invalid || error) && <p role="alert" className="error">{invalid || error}</p>}
        {draft && <div className="actions"><button className="btn primary" disabled={busy || Boolean(invalid)} onClick={save}>Save plan</button>
          <button className="btn" disabled={busy} onClick={() => {setDraft(null);setError("");}}>Discard changes</button></div>}
        <div className="plan-assumptions"><h3>Funding order</h3>
          {settings.funding_accounts.length ? <ol>{settings.funding_accounts.map(a =>
            <li key={a.record_id}>{file.records.find(r => r.id === a.record_id)?.name || "Account to review"}</li>)}</ol> : <p>Funding accounts to review.</p>}
          <button className="link" disabled={Boolean(draft)} onClick={() => navigateSection("retirement")}>Review retirement assumptions</button>
        </div>
      </section>
      <section className="panel advice-figure plan-outlook"><h2>Retirement outlook</h2>
        <ChartPrices value={chartMode} onChange={setChartMode}/>
        {previewOnly([shown],chartMode) && <p className="form-hint">Preview only. Saving this plan keeps its own inflation assumption.</p>}
        {preview.error ? <p role="alert">{preview.error} <button className="link" onClick={preview.retry}>Retry</button></p>
        : !report || preview.updating ? <p role="status">{invalid ? "Complete the goal to update the projection." : "Updating projection…"}</p>
        : report.rows.length ? <>
          <div className="outlook-pair"><div><small>Super runs out</small><b>{!report.has_super_funding ? "No Super selected" : report.super_depleted_date ? shortDate(report.super_depleted_date) : "Beyond projection"}</b></div>
            <div><small>First spending shortfall</small><b>{report.first_shortfall_date ? shortDate(report.first_shortfall_date) : "Covered throughout"}</b></div></div>
          <YearFunding files={[shown]} reports={[report]} chartMode={chartMode}/>
        </> : <ul>{report.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
      </section>
    </div>
    <PlanPosition file={file} totals={totals} prefs={prefs}/>
    {prefs.mix && <AssetAllocation file={file} totals={totals} navigate={navigateSection}/>}
  </div>;
}

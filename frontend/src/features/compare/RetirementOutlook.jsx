import React from "react";
import { ageOn, money, shortDate } from "../../shared/format";
import "./retirement-outlook.css";
import { YearFunding } from "../planning/YearFunding";
import { goalDescription } from "../planning/SpendingGoals";

const sideName = i => i === 0 ? "Left" : "Right";
const yearOf = date => Number(date.slice(0, 4));
function timeLabel(date, dob) {
  return dob && dob <= date ? "age " + ageOn(dob, date) : String(yearOf(date));
}
function displayAge(date, dob) {
  return dob && dob <= date ? "Age " + ageOn(dob, date) : shortDate(date);
}
export function RetirementOutlook({files, reports, previews, editAssumptions, editing, budgetEditors, priceControls}) {
  const ready = files.map((_,i) => Boolean(reports[i]?.rows.length));
  const dobs = files.map(f => f.planning.retirement.date_of_birth);
  const gaps = reports.map(r => r?.rows.find(row => Number(row.gap) > 0));
  const aligned = ready.every(Boolean) && reports[0].retirement_date === reports[1].retirement_date;
  const yearsApart = aligned && gaps.every(Boolean) ? gaps[1].year - gaps[0].year : 0;
  const heading = yearsApart
    ? files[yearsApart < 0 ? 1 : 0].name + " falls short " + Math.abs(yearsApart) + (Math.abs(yearsApart) === 1 ? " year" : " years") + " earlier."
    : "Will the retirement budget last?";
  const cell = (i, type) => {
    const report = reports[i], settings = files[i].planning.retirement;
    if (type === "budget" && settings.annual_target != null)
      return <>{money(settings.annual_target)} a year<small>At {shortDate(files[i].as_of)} prices</small></>;
    if (type === "goals") return settings.goals?.length
      ? settings.goals.map(goal => <div key={goal.id}>{goal.name || "Draft goal"}<small>{goal.annual_amount !== "" ? goalDescription(goal) : "Amount pending"}</small></div>)
      : "No additional goals";
    if (type === "review") {
      const reviews=files[i].records.filter(r=>r.kind==="Super" && r.details.super_review);
      return reviews.length?reviews.map(r=>{
        const s=r.details.super_review;
        return <div key={r.id}>{s.fund} · {s.option}
          <small>{s.cash_pct}% Cash · {s.order} · {money(s.draw)} annual draw</small>
          <small>On {money(s.amount)} · {money(s.cost)} year 1 investment costs · {money(s.cash_year_five)} Cash after year 5</small></div>;
      }):"No product review";
    }
    if (!ready[i]) return <span className="ret-pending">{previews[i].error ? "Calculation unavailable" : report ? "Pending" : "Calculating…"}</span>;
    if (type === "retire") return displayAge(report.retirement_date,dobs[i]);
    if (type === "super") return !report.has_super_funding ? "No Super account selected"
      : report.super_depleted_date ? displayAge(report.super_depleted_date,dobs[i]) : "Still has funds at "+timeLabel(report.horizon_end,dobs[i]);
    if (type === "gap") return gaps[i] ? displayAge(gaps[i].date,dobs[i]) : "Covered through "+timeLabel(report.horizon_end,dobs[i]);
    return "Pending";
  };
  return <div className="ret-outlook">
    <section className="ret-summary" aria-label="Retirement budget comparison">
      <h3>{heading}</h3>
      <table><thead><tr><th scope="col">Retirement outlook</th>{files.map((file,i) =>
        <th key={file.id} scope="col"><span className={"cmp-legend side-"+i}>{file.name}</span></th>)}</tr></thead>
      <tbody>{[["budget","Base annual budget"],...(files.some(f => f.planning.retirement.goals?.length) ? [["goals","Additional spending"]] : []),
        ...(files.some(f=>f.records.some(r=>r.details.super_review))?[["review","Super product review · separate zero-growth illustration"]]:[]),
        ["retire","Retirement starts"],["super","Super savings run out"],
        ["gap","First year the budget falls short"]].map(([type,label]) => <tr key={type} className={"ret-row-"+type}>
        <th scope="row">{label}</th>{files.map((file,i) => <td key={file.id}>{cell(i,type)}</td>)}</tr>)}</tbody>
      <tfoot><tr><td></td>{files.map((file,i) => <td key={file.id}>
        {reports[i]?.issues[0] && <p>{reports[i].issues[0]}</p>}
        <button className="link" disabled={Boolean(editing && editing !== file.id)} onClick={() => editAssumptions(file)}>
          Edit {sideName(i).toLowerCase()} retirement assumptions</button>
      </td>)}</tr></tfoot></table>
      {ready.some(Boolean) && <p>After Super runs out, other savings and income can still pay the bills. A shortfall starts when all available sources together fall below the budget.</p>}
    </section>
    <div className="ret-live-workbench">
      {budgetEditors}
      <YearFunding {...{files,reports,...priceControls}}/>
    </div>
  </div>;
}

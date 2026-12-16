import React, { useEffect, useState } from "react";
import { api } from "../../shared/api";
import { shortDate } from "../../shared/format";
import "./planning.css";

const format = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" });
const aud = (value) => value == null ? "Pending" : format.format(Number(value));

function PensionCheck({ check }) {
  if (!check) return null;
  return <section className="planning-details">
    <h4>Age Pension means-test worksheet</h4>
    <p className="planning-help">Single Australian resident homeowner, standard rate. Rules at {shortDate(check.rules_date)}.
      The principal home is exempt. All financial holdings and personal possessions are included.
      This illustration assumes no deductible debts, other assessable income, gifts or special arrangements.</p>
    {check.assessable_assets != null && <dl className="planning-results">
      {[
        ["Financial assets for deeming", check.financial_assets],
        ["Total assessable assets", check.assessable_assets],
        ["Deemed income per year", check.deemed_income],
        ["Assets test per fortnight", check.asset_test],
        ["Income test per fortnight", check.income_test],
        ["Estimated gross payment per fortnight", check.fortnight],
      ].map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{aud(value)}</dd></div>)}
    </dl>}
    {check.limiting_test && <p className="planning-help">{check.limiting_test} test determines this estimate. The saved payment schedule is reviewed separately.</p>}
    {check.issues.map(issue => <p className="planning-help" key={issue}>{issue}</p>)}
    <div className="planning-links">
      {[["Payment rates","how-much-age-pension-you-can-get"],["Assets test","assets-test-for-age-pension"],
        ["Income test","income-test-for-age-pension"],["Deeming rates","deeming"]].map(([label,path]) =>
        <a key={path} href={"https://www.servicesaustralia.gov.au/"+path+"?context=22526"} target="_blank" rel="noreferrer">{label}</a>)}
    </div>
  </section>;
}

export function RetirementPayments({ result, settings }) {
  const first = result.first_year;
  const scheduled = result.recorded_payments || {};
  const governmentLines = settings.income_sources.filter(line => line.kind === "Government payment" && line.from_year === 1);
  const governmentLabel = governmentLines.length === 1 ? governmentLines[0].name : "Government payments";
  const sources = [["government",governmentLabel],["super_draw","Withdrawals from super"]];
  const difference = sources.some(([key]) => scheduled[key] != null && first && Math.abs(scheduled[key]-first[key]) >= 0.005);
  const rows = first && [
    [governmentLabel, first.government],
    ["Withdrawals from super", first.super_draw],
    ...(Number(first.other_income) ? [["Other income", first.other_income]] : []),
    ...(Number(first.other_draw) ? [["Withdrawals from other accounts", first.other_draw]] : []),
    ["Spending covered", first.funded_spending],
    ...(Number(first.gap) ? [["Unfunded spending", first.gap]] : []),
  ];
  return <div className="retirement-payments">
    <h3>First-year retirement payments</h3>
    {first ? <>
      <p className="planning-help">From {shortDate(result.retirement_date)} · Super in the funding schedule {aud(first.super_opening)} · Government payment status: {settings.pension_status.toLowerCase()}.</p>
      <table className="planning-table">
        <thead><tr><th>Source</th><th>Per year</th><th>Monthly average</th><th>Fortnightly average</th></tr></thead>
        <tbody>{rows.map(([label,value]) => <tr key={label}><th>{label}</th><td>{aud(value)}</td><td>{aud(value/12)}</td><td>{aud(value/26)}</td></tr>)}</tbody>
      </table>
      <p className="planning-help">Averages use 12 months or 26 fortnights. Super withdrawals use the client's own capital. The spending figure excludes excess withdrawals retained in cash.</p>
    </> : <p className="planning-help">{result.issues?.[0] || "Complete the retirement assumptions to see payments."}</p>}
    {first && <section className="planning-details">
      <h4>{difference ? "Review payment differences" : "Cross-check against financial records"}</h4>
      <table className="planning-table">
        <thead><tr><th>First-year source</th><th>Scheduled in records</th><th>Retirement model</th><th>Schedule less model</th></tr></thead>
        <tbody>{sources.map(([key,label]) => <tr key={key}><th>{label}</th><td>{key in scheduled ? aud(scheduled[key]) : "No dated schedule"}</td>
          <td>{aud(first[key])}</td><td>{scheduled[key] != null ? aud(scheduled[key]-first[key]) : "—"}</td></tr>)}</tbody>
      </table>
      <p className="planning-help">Scheduled amounts use payment dates in the first projection year. Review differences for timing, withholding, overlapping payment instructions or changes in spending.</p>
    </section>}
    <PensionCheck check={result.pension_check} />
    {settings.evidence && <section className="planning-details"><h4>Saved payment assumptions</h4><p className="planning-help">{settings.evidence}</p></section>}
  </div>;
}

export function SuperReview({ clientId, file, open }) {
  const [state, setState] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const path = "/clients/"+encodeURIComponent(clientId)+"/files/"+encodeURIComponent(file.id)+"/retirement";
    api(path).then(result => { if (active) setState({result}); },
      error => { if (active) setState({error:error.message}); });
    return () => { active = false; };
  }, [clientId, file.id, file.version, attempt]);
  return <section className="super-review" aria-label="Retirement payments from this financial file">
    {state?.result ? <RetirementPayments result={state.result} settings={file.planning.retirement} />
      : state?.error ? <p role="alert">{state.error} <button className="link" onClick={() => {setState(null);setAttempt(attempt+1);}}>Retry</button></p>
      : <p role="status">Calculating retirement payments…</p>}
    <button className="btn" onClick={open}>Open retirement assumptions and annual schedule</button>
  </section>;
}

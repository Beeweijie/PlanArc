import React, { useState } from "react";
import { ageOn, money, shortDate } from "../../shared/format";
import { PlanReview } from "../compare/CompareAnalysis";
import { goalDescription } from "../planning/SpendingGoals";
import { comparisonBasis } from "../planning/priceBasis";
import { budgetAtYear, decisionYears } from "./decisionYears";

function comparableDate(date, dob) {
  if (!date) return "Beyond projection";
  const age = ageOn(dob, date);
  if (age == null) return shortDate(date);
  return "Age " + age + " · " + shortDate(date);
}

function SavedOutcomes({files, results, annualRate}) {
  const retirement = files.map((_,i) => results[i]?.planning?.retirement);
  const hasRows = retirement.some(r => r?.rows?.length);
  const currency = value => value == null ? "Pending" : money(value);
  const basis = comparisonBasis(files,annualRate);
  const price = (value,i) => value == null ? "Pending" : money(Number(value) * (basis?.factors[i] ?? 1));
  const years = decisionYears(files,retirement);
  const rows = hasRows ? [
    ["Annual inflation", (_,i) => {
      const rate = files[i].planning.retirement.inflation_pct;
      return rate == null ? "Pending" : Number(rate) + "%";
    }],
    ["Base annual budget", (_,i) => price(files[i].planning.retirement.annual_target,i)],
    ...years.map(year => ["Budget in retirement year " + year, (r,i) =>
      r?.rows?.length && year > r.rows.length ? "Outside projection" : price(budgetAtYear(r,year),i)]),
    ["Super runs out", (r,i) => !r?.rows?.length ? "Pending" : r.has_super_funding ? comparableDate(r.super_depleted_date,files[i].planning.retirement.date_of_birth) : "No Super selected"],
    ["First spending shortfall", (r,i) => r?.rows?.length ? comparableDate(r.first_shortfall_date,files[i].planning.retirement.date_of_birth) : "Pending"],
  ] : [
    ["Extra loan repayments / month", (_,i) => currency(files[i].mortgage)],
    ["Investment contributions / month", (_,i) => currency(files[i].invest)],
    ["Estimated interest saved", (_,i) => currency(results[i]?.interest_saved)],
  ];
  return <div className="table-scroll"><table><thead><tr><th>At the meeting</th>
    {files.map((f,i) => <th key={f.id}>{i ? "Compared with" : "Selected"}<br/>{f.name}<small>v{f.version} · {shortDate(hasRows && basis ? basis.date : f.as_of)} dollars</small></th>)}
    </tr></thead><tbody>{rows.map(([label,read]) => <tr key={label}><th scope="row">{label}</th>
      {retirement.map((r,i) => <td key={files[i].id}>{read(r,i)}</td>)}</tr>)}</tbody></table></div>;
}

export function DecisionSummary({choice, client}) {
  const plan = choice.plan;
  const settings = plan.planning?.retirement;
  const report = choice.result?.planning?.retirement;
  const files = [plan, choice.compared_file].filter(Boolean);
  const results = [choice.result, choice.compared_result];
  return <article className="decision-summary">
    <header><small>{client.name} · {shortDate(choice.date)}</small><h2>Your financial plan</h2>
      <p>Selected strategy · {choice.name}</p></header>
    {choice.client_question && <section><h3>Your question</h3><p>{choice.client_question}</p></section>}
    {settings?.goals?.length > 0 && <section><h3>Planned spending</h3>
      {settings.goals.map(goal => <p key={goal.id}><b>{goal.name}</b> · {goalDescription(goal)} at {shortDate(plan.as_of)} prices.</p>)}</section>}
    <SavedOutcomes files={files} results={results} annualRate={choice.comparison_inflation_pct}/>
    {choice.comparison_inflation_pct != null && <p>Retirement budgets use {choice.comparison_inflation_pct}% assumed annual inflation between the file dates.</p>}
    {!choice.compared_file && <p>Only the selected file was recorded at this meeting.</p>}
    {report?.rows?.length > 0 && <section><h3>Where the money comes from</h3>
      {report.rows.filter((row,i) => (i===0 || settings.goals?.some(g=>Number(g.start_year)===i+1)) &&
        Number(row.spending_price_factor)>0 && row.spending_sources).map(row =>
        <p key={row.year}>In retirement year {row.year}, spending is funded by {[
        ["government","government payments"],["super","Super withdrawals"],["other_income","other income"],["other_funds","other accounts or carried cash"]
      ].filter(([key])=>Number(row.spending_sources[key]) > 0).map(([key,label])=>
        money(Number(row.spending_sources[key]) / Number(row.spending_price_factor)) + " in " + label
      ).join(", ") || "no available income or withdrawals"} ({shortDate(plan.as_of)} prices).
      {Number(row.gap)>0 && " Unfunded amount "+money(row.gap/row.spending_price_factor)+"."}</p>)}
      <p>{settings.funding_accounts.map(a => plan.records.find(r=>r.id===a.record_id)?.name).filter(Boolean).join(" → ") || "No spending accounts selected"}.</p>
      <p>{settings.net_return_pct}% assumed annual net return · {settings.inflation_pct}% assumed inflation · {settings.years} retirement years.</p>
      <p>Government payments · {settings.pension_status}.{settings.income_sources.filter(line=>line.kind==="Government payment").map(line =>
        " " + line.name + " from retirement year " + line.from_year + (line.to_year ? " through year " + line.to_year : "") + ".")}</p>
    </section>}
    <section><h3>Reason for the decision</h3><p className="preserve">{choice.rationale || "No reason recorded at the meeting."}</p></section>
  </article>;
}

export function DecisionReview({choice, client, actual, totals}) {
  const [show,setShow] = useState(false);
  const retirement = choice.result?.planning?.retirement;
  const row = retirement?.rows?.find(r=>r.date === actual?.as_of);
  return <div className="decision-review">
    <button className="btn" onClick={() => window.print()}>Print client summary</button>
    {actual && <button className="btn" aria-expanded={show} onClick={()=>setShow(!show)}>Review against latest Actual</button>}
    {show && actual && <section><h3>{actual.name} · {shortDate(actual.as_of)}</h3>
      {row?.closing_by_account && <><h4>Retirement funding accounts · nominal AUD at this date</h4>
        {Object.entries(row.closing_by_account).map(([id,forecast]) => {
          const live = actual.records.find(r=>r.id===id);
          const recorded = live && (totals?.investment_accounts?.[id]?.total ?? totals?.record_amounts?.[id]);
          return <div className="detail-row" key={id}><span>{choice.plan.records.find(r=>r.id===id)?.name || id}</span>
            <b>Expected {money(forecast)} · Actual {recorded == null ? "Pending" : money(recorded)}</b></div>;
        })}</>}
      {retirement?.rows?.length > 0 && !row && <p>Retirement balances are recorded at projection year ends. This Actual is dated {shortDate(actual.as_of)}.</p>}
      <PlanReview clientId={client.id} files={[choice.plan,actual]} results={[choice.result,{position:totals}]}/>
    </section>}
  </div>;
}

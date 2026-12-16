import React, { useEffect, useState } from "react";
import { api } from "../../shared/api";
import { money, shortDate } from "../../shared/format";
import { NetWorthPlot, pointKey } from "./NetWorthPlot";
import { BalanceSnapshot, shouldShowSnapshot } from "./BalanceSnapshot";
import { TrendRange, shiftYears } from "./TrendRange";
import "./timeline.css";

const metrics = [
  {key:"worth", label:"Net worth", real:true},
  {key:"super", label:"Superannuation", real:true},
  {key:"assets", label:"Total assets", real:true},
  {key:"debt", label:"Debt"},
  {key:"cash", label:"Liquid cash"},
  {key:"property", label:"Property"},
  {key:"investments", label:"Investments"},
  {key:"deposits", label:"Term deposits"},
  {key:"other", label:"Other assets"},
];
const pastOptions = [["all","All actuals"],["10","10 years"],["5","5 years"],["3","3 years"],["1","1 year"],["0","Latest actual only"],["custom","Choose start date…"]];
const displayAmount = value => value == null ? "Pending" : money(value);
const dateWithAge = p => shortDate(p.date) + (p.age == null ? "" : " · Age " + p.age);

function useProjection(url, version, attempt) {
  const [response, setResponse] = useState(null);
  useEffect(() => {
    let active = true;
    if (url) api(url).then(
      points => { if (active) setResponse({url,version,attempt,points}); },
      error => { if (active) setResponse({url,version,attempt,error:error.message}); },
    );
    return () => { active = false; };
  }, [url,version,attempt]);
  return url && response?.url === url && response.version === version && response.attempt === attempt ? response : null;
}

export function FinancialTimeline({client, actuals, positions, openFile}) {
  const plans = client.plans.filter(p => p.kind === "Plan" && p.as_of).reverse().sort((a,b) => b.as_of.localeCompare(a.as_of));
  const latest = actuals.at(-1);
  const actual = client.plans.find(f => f.id === latest?.file_id);
  const [choice, setChoice] = useState(actual ? "baseline" : plans[0]?.id || "");
  const [past, setPast] = useState("all");
  const [futureChoice, setFuture] = useState("auto");
  const [customStart, setStart] = useState("");
  const [customEnd, setEnd] = useState("");
  const [measure,setMeasure] = useState("worth");
  const [showReal,setShowReal] = useState(false);
  const [inspected, inspect] = useState("");
  const [attempt, retry] = useState(0);

  const plan = plans.find(p => p.id === choice);
  const file = plan || actual;
  const anchor = latest?.date || file?.as_of;
  const savedRetirement = positions[file?.id]?.retirement_date;
  const retirement = savedRetirement || positions[actual?.id]?.retirement_date;
  const limit = positions[file?.id]?.forecast_limit;
  const canRetire = retirement > anchor && retirement > file?.as_of && retirement <= limit;
  const defaultFuture = canRetire ? "retirement" : plan ? "term" : "1";
  const future = (futureChoice === "auto" || (futureChoice === "retirement" && !canRetire) ||
    (futureChoice === "term" && !plan)) ? defaultFuture : futureChoice;
  const planEnd = plan && shiftYears(plan.as_of, plan.years);
  const windowStart = past === "all" || !latest ? actuals[0]?.date || anchor
    : past === "custom" ? customStart : shiftYears(anchor, -Number(past));
  const windowEnd = future === "retirement" ? retirement : future === "term" ? planEnd
    : future === "custom" ? customEnd : shiftYears(anchor, Number(future));
  const badStart = latest && (!windowStart || windowStart > anchor);
  const badEnd = future !== "0" && file && (!windowEnd || windowEnd > limit || (future !== "term" && windowEnd <= anchor));
  const valid = !badStart && !badEnd;
  const history = actuals.filter(p => p.date >= windowStart);
  const activeForecast = !!file && future !== "0" && !badEnd;
  const canProject = activeForecast && windowEnd >= file.as_of && windowEnd >= anchor;
  const path = "/clients/" + encodeURIComponent(client.id) + "/files/";
  const defaultTerm = future === "term" || (future === "1" && windowEnd === shiftYears(file?.as_of, plan?.years || 1));
  const planUrl = plan && canProject ? path + encodeURIComponent(plan.id) + "/forecast" + (defaultTerm ? "" : "?through=" + windowEnd) : "";
  const baseUrl = actual && canProject ? path + encodeURIComponent(actual.id) + "/baseline"
    + (windowEnd === shiftYears(actual.as_of, 1) ? "" : "?through=" + windowEnd) : "";
  const base = useProjection(baseUrl, actual?.version, attempt);
  const scenario = useProjection(planUrl, plan?.version, attempt);
  const loaded = plan ? scenario : base;
  const inWindow = p => p.date >= anchor && p.date <= windowEnd;
  const forecast = (loaded?.points || []).filter(inWindow);
  const benchmark = plan && forecast.length ? (base?.points || []).filter(p => inWindow(p) && p.date >= forecast[0].date) : [];
  const points = [...history,...forecast];
  const selected = points.find(p => pointKey(p) === inspected) || history.at(-1) || forecast[0];
  const recorded = selected?.file_id ? selected : latest;
  const projected = selected && !selected.file_id ? selected : forecast.at(-1);
  const baselineAtDate = projected && benchmark.find(p => p.date === projected.date);
  const categories = metrics.filter(s => !["deposits","other"].includes(s.key) ||
    points.some(p => p[s.key] === null || Number(p[s.key]) !== 0 && p[s.key] != null));
  const metric = categories.find(s=>s.key===measure) || metrics[0];
  const balanceCategories = categories.filter(s => s.key !== "assets");
  const snapshot = shouldShowSnapshot(history, forecast, balanceCategories, benchmark);
  const forecastLabel = plan ? "Plan forecast" : "Baseline forecast";
  const forecastGroups = forecast.length > 36 ? Object.entries(Object.groupBy(forecast,p=>p.date.slice(0,4)))
    .map(([year,group]) => [forecastLabel + " · " + year, group]) : [[forecastLabel,forecast]];
  const periods = [["Actual files",history], ...forecastGroups];
  const atRetirement = projected?.date && projected.date === retirement;
  const inflation = file?.planning?.retirement?.inflation_pct;
  const adjusted = showReal && metric.real && inflation != null;
  const futureOptions = [["0","No forecast",!actual],["1","1 year"],["3","3 years"],["5","5 years"],["10","10 years"],
    ...(plan ? [["term","Saved plan term"]] : []),["retirement","To retirement" + (canRetire ? " · " + retirement.slice(0,4) : ""), !canRetire],["custom","Choose end date…"]];
  function changePast(next) {
    if (next === "custom" && !customStart) setStart(shiftYears(anchor,-5));
    setPast(next); inspect("");
  }
  function changeFuture(next) {
    if (next === "custom" && !customEnd) setEnd(canRetire ? retirement : shiftYears(anchor,5));
    setFuture(next); inspect("");
  }
  return <section className="panel timeline-panel" aria-label="Client net worth timeline">
    <header className="timeline-header"><h2>Balances over time</h2>
      {file && <label className="timeline-source">Forecast plan
        <select aria-label="Forecast plan" value={plan?.id || "baseline"} onChange={e => {setChoice(e.target.value); inspect("");}}>
          {actual && <option value="baseline">Baseline from latest Actual</option>}
          {plans.map(p => <option key={p.id} value={p.id}>{p.name} · {shortDate(p.as_of)}</option>)}
        </select>
      </label>}
    </header>
    {anchor && <div className="trend-toolbar">
      <TrendRange side="Past" value={past} change={changePast} options={pastOptions} day={customStart}
        setDay={v=>{setStart(v); inspect("");}} max={anchor} disabled={!latest}/>
      <TrendRange side="Future" value={future} change={changeFuture} options={futureOptions} day={customEnd}
        setDay={v=>{setEnd(v); inspect("");}} min={anchor} max={limit} disabled={!file}/>
      {valid && selected && !snapshot && <label className="trend-inspect">Inspect date
        <select aria-label="Inspect date" value={pointKey(selected)} onChange={e => inspect(e.target.value)}>
          {periods.filter(([,group]) => group.length).map(([name,group]) => <optgroup label={name} key={name}>
            {group.map(p => <option key={pointKey(p)} value={pointKey(p)}>{dateWithAge(p)} · {p.name || "Forecast"}</option>)}
          </optgroup>)}
        </select>
      </label>}
    </div>}

    {!valid && <p className="trend-message" role="status">{badStart ? "Choose a past start date on or before " + shortDate(anchor) + "."
      : "Choose a future end date after " + shortDate(anchor) + " and within the file’s forecast limit."}</p>}
    {valid && snapshot && <BalanceSnapshot actual={actual} recorded={latest} categories={balanceCategories}
      projection={forecast} selected={selected} inspect={inspect} isBaseline={!plan} primary={metrics[0]}/>}
    {valid && selected && !snapshot && <>
      <div className="history-explorer">
        <section className="history-chart" aria-label={metric.label+" trend"}>
          <div className="history-heading">
            <label>Measure <select value={metric.key} onChange={e=>setMeasure(e.target.value)}>
              {categories.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}
            </select></label>
            <div><span>{selected.file_id ? "Actual" : forecastLabel} · {dateWithAge(selected)}</span>
              <strong>{displayAmount(selected[metric.key])}</strong></div>
          </div>
          {metric.real && forecast.length>0 && <label className="chart-prices">
            <input type="checkbox" style={{width:16,height:16}} checked={!!adjusted} disabled={inflation==null}
              onChange={e=>setShowReal(e.target.checked)}/> Show inflation-adjusted values
            {inflation==null?" · Set inflation in retirement settings":" · "+Number(inflation)+"%"}
          </label>}
          <NetWorthPlot actuals={history} projection={forecast} benchmark={benchmark} selected={selected} adjusted={adjusted}
            inspect={inspect} primary={metric} forecastLabel={forecastLabel}/>
          {projected && <div className="history-caption">
            <span>{atRetirement ? "At retirement" : "Forecast"} · {shortDate(projected.date)}</span>
            {adjusted && <span>After inflation <b>{displayAmount(projected["real_"+metric.key])}</b></span>}
            {baselineAtDate && <span>Baseline <b>{displayAmount(baselineAtDate[metric.key])}</b>
              {baselineAtDate[metric.key]!=null && projected[metric.key]!=null && <> · Plan difference <b>{money(projected[metric.key]-baselineAtDate[metric.key])}</b></>}</span>}
          </div>}
        </section>
        <div className="history-balances">
          <table aria-label="Balances by measure"><thead><tr><th scope="col">Measure</th>
            {recorded && <th scope="col">Actual<small>{shortDate(recorded.date)}</small></th>}
            {projected && <th scope="col">Forecast<small>{shortDate(projected.date)}</small></th>}
          </tr></thead><tbody>
            {categories.map(s=><tr key={s.key} data-selected={metric.key===s.key}>
              <th scope="row"><button onClick={()=>setMeasure(s.key)} aria-pressed={metric.key===s.key}>{s.label}</button></th>
              {recorded && <td>{displayAmount(recorded[s.key])}</td>}
              {projected && <td>{displayAmount(projected[s.key])}</td>}
            </tr>)}
          </tbody></table>
        </div>
      </div>
    </>}
    <div className="timeline-foot">
      {!actuals.length && <p className="timeline-note">Add a dated Actual file with a balance to start the history.</p>}
      {valid && canProject && !loaded && <p className="timeline-note" role="status">Loading forecast…</p>}
      {valid && (loaded?.error || (plan && base?.error)) && <p className="timeline-note" role="status">Forecast unavailable. {loaded?.error || base?.error} <button className="link" onClick={() => retry(attempt+1)}>Try again</button></p>}
      {valid && activeForecast && (!canProject || loaded?.points && !forecast.length) && <p className="timeline-note">
        {windowEnd < file.as_of ? "The plan starts after this window. Choose a longer future range."
          : windowEnd < anchor ? "This plan ends before the latest actual. Choose a longer future range." : "Add an opening balance to calculate the forecast."}</p>}
      {valid && snapshot && forecast.length > 0 && <p className="timeline-note">Review rates and growth assumptions to complete the forecast.{" "}
        <button className="link" onClick={() => openFile(file.id)}>{plan ? "Open plan" : "Open actual file"}</button></p>}
      {valid && forecast.length > 0 && <p className="timeline-note">AUD · {adjusted ?
        "After-inflation values use " + shortDate(file.as_of) + " prices and " + Number(inflation) + "% annual inflation." : "Nominal amounts."}
        {plan && <> The plan allocates {money(plan.invest)} per month to investments and up to {money(plan.mortgage)} to extra loan repayments.</>}
        {retirement > anchor && windowEnd > retirement && <> Beyond retirement, projections continue the payment schedules in this file.</>}</p>}
      {activeForecast && file && <p className="timeline-note">{!retirement ? "Set a retirement date or a birth date and retirement age to forecast to retirement. "
        : "Retirement " + shortDate(retirement) + (savedRetirement ? ". " : " from the latest Actual. ")}
        <button className="link" onClick={() => openFile(file.id,"retirement")}>Retirement settings</button>
        {valid && !snapshot && retirement && forecast.some(p => p.date === retirement) && <> · <button className="link" onClick={()=>inspect("forecast-"+retirement)}>Inspect retirement balance</button></>}
      </p>}
      {valid && selected?.drivers && Object.keys(selected.drivers).length > 0 && <section className="timeline-drivers"><h3>Payments and transfers this period</h3>
        <div>{Object.entries(selected.drivers).map(([kind,amount]) => <p key={kind}><span>{kind}</span><strong>{displayAmount(amount)}</strong></p>)}</div>
      </section>}
    </div>
  </section>;
}

import React, { useState } from "react";
import { ageOn, money, shortDate } from "../../shared/format";
import { comparisonBasis } from "./priceBasis";
import { annualFigures, parts } from "./retirementSeries";
import { RetirementChart } from "./RetirementChart";
import { retirementEvents } from "./retirementEvents";
import { SuperBalanceSummary } from "./SuperBalance";
import "./funding.css";

function YearShortcuts({series, selected, select, mode,events}) {
  if(mode==="Super balance")return <div className="year-jumps">
    {events.map(({year,label,kind},index)=><button key={index} type="button" aria-pressed={selected===year}
      title={"Year "+year} onClick={()=>select(year)}>{kind==="cross"?"Yr "+year+" · ":""}{label}</button>)}
  </div>;
  const stops = new Map();
  const add = (year,label) => {
    const list=stops.get(year) || new Set();
    list.add(label);
    stops.set(year,list);
  };
  for (const [i,rows] of series.entries()) {
    const prefix = series.length===1 ? "" : i ? "Right " : "Left ";
    const gap = rows.find(r=>r.gap>0);
    if(gap) add(gap.row.year,prefix+(prefix ? "first gap" : "First gap"));
    rows.forEach(({row},j)=>{
      if(j>0 && Number(rows[j-1].row.goals_today)!==Number(row.goals_today)) {
        add(j,"Before change");
        add(j+1,"New budget");
      }
    });
  }
  for(const {year,label,kind} of events){
    if(kind!=="goal"&&kind!=="end"&&kind!=="pension")continue;
    const labels=stops.get(year);
    if(labels){
      labels.delete("Before change");
      labels.delete("New budget");
      labels.add(label);
    }
  }
  if(!stops.size) return null;
  return <div className="year-jumps">{[...stops].sort(([a],[b])=>a-b).map(([year,labels])=>
    <button key={year} aria-pressed={selected===year} onClick={()=>select(year)}>
      Yr {year} · {[...labels].join(" / ")}</button>)}</div>;
}

function YearDifference({left,right,mode,selected}) {
  const diff = key=>Math.round(right[key]-left[key]);
  const signed = v=>v>0 ? "+"+money(v) : money(v);
  const changes = parts.filter(([key])=>diff(key)!==0);
  const summary = diff("budget")===0 ? "Both budgets are equal." : "Budget "+signed(diff("budget"));
  return <div className="budget-difference">
    <span>Year {selected} · Right − left</span><b>{summary}</b>
    {mode==="Funding" && changes.map(([key,label])=><b key={key}>{label} {signed(diff(key))}</b>)}
  </div>;
}

function Details({file, entry, report, selected, aligned, visibleParts, showCovered}) {
  if(!entry) return <div className="funding-file"><strong>{file.name}</strong>
    <p>{report?.rows.length ? "Outside this projection." : report ? "Complete retirement assumptions to see funding." : "Waiting for projection."}</p></div>;
  const {row,base,goals,once,budget,balance,nominal} = entry;
  const dob=file.planning.retirement.date_of_birth;
  const age = ageOn(dob, row.date);
  return <div className="funding-file">
    <strong>{file.name}</strong>
    <div className="year-total"><b>{money(budget)}</b><small>Year {selected} budget · {shortDate(row.date)}{age!=null && " · Age "+age}</small></div>
    {!aligned && <small>At {shortDate(file.as_of)} prices · </small>}
    <small>Base {money(base)} · Goals {money(goals)}{once>0 && " · One-off "+money(once)}</small>
    {showCovered && <small className="covered">Spending covered {money(budget-entry.gap)}</small>}
    <dl>{visibleParts.map(([key,label,color,style])=>
      <div key={key} className={key==="gap" && entry.gap>0 ? "year-short" : ""}>
        <dt><i className={style} style={{color}}/>{label}</dt><dd>{money(entry[key])}</dd></div>)}
      {balance!=null && <div className="year-balance"><dt>Super at year end</dt><dd>{money(balance)}</dd></div>}</dl>
    {Object.keys(row.draws).length>0 && <details className="year-draws"><summary>Account withdrawals</summary>
      <dl>{Object.entries(row.draws).map(([id,amount])=><div key={id}>
        <dt>{file.records.find(r=>r.id===id)?.name || id}</dt><dd>{money(amount*nominal)}</dd></div>)}</dl>
      <small>Unspent cash carried forward · {money(row.cash_carried * nominal)}</small>
    </details>}
    {report.rows.some(r=>Number(r.spending_sources.government)>0) &&
      <small className="pension-basis">Government payments · {file.planning.retirement.pension_status}</small>}
  </div>;
}

export function ChartPrices({value,onChange}) {
  return <label className="chart-prices">Retirement charts
    <select aria-label="Retirement chart amounts" value={value} onChange={e=>onChange(e.target.value)}>
      <option value="base">Saved inflation · File-date prices</option>
      <option value="future">Saved inflation · Future dollars</option>
      <option value="none">0% inflation · Preview only</option>
    </select>
  </label>;
}

export function YearFunding({files, reports, annualRate="", setAnnualRate, fixedMode, selection,chartMode}) {
  const [localYear, setLocalYear] = useState(1);
  const [localMode,setMode] = useState("Funding");
  const [localFuture,setLocalFuture] = useState(false);
  const mode=fixedMode || localMode;
  const {year=localYear,setYear=setLocalYear}=selection||{};
  const future=chartMode ? chartMode==="future" : localFuture;
  const years = Math.max(0, ...reports.map(report => report?.rows.length || 0));
  const selected = years ? Math.min(year, years) : year;
  const basis = comparisonBasis(files, chartMode==="none"?0:annualRate);
  const currentPrices = !!basis && !future;
  const sharedStart = reports.length<2 || reports[0]?.retirement_date===reports[1]?.retirement_date;
  const comparable = future ? sharedStart || !reports.every(r=>r?.rows.length) : !!basis;
  const series = reports.map((report,i)=>(report?.rows || []).map(row=>
    annualFigures(report,row,basis?.factors[i] ?? 1,future,files[i].records)));
  const events=retirementEvents(files,series,comparable);
  function yearLabel(year){
    if(mode!=="Super balance")return year;
    const ages=series.map((rows,i)=>ageOn(files[i].planning?.retirement?.date_of_birth,rows[year-1]?.row.date || ""));
    return "Year "+year+(ages[0]!=null && ages.every(a=>a===ages[0])?" · Age "+ages[0]:"");
  }
  const entries = series.map(rows=>rows[selected-1]);
  const [left,right] = entries;
  const visibleParts = parts.filter(([key])=>key==="gap" || entries.some(r=>r?.[key]>0));
  const showCovered = entries.some(r=>r?.gap>0);
  return <section className="year-funding" aria-label={mode+" by retirement year"}>
    {(!fixedMode||!chartMode)&&<div className="funding-nav">
      {!fixedMode && <div className="plot-switch" role="group" aria-label="Retirement chart">
        {["Funding","Budget","Super balance"].map(m=><button key={m} aria-pressed={mode===m} onClick={()=>setMode(m)}>{m}</button>)}
      </div>}
      {!chartMode&&<select aria-label="Show amounts in" value={future ? "future" : "base"} onChange={e=>setLocalFuture(e.target.value==="future")}>
        <option value="base">File-date prices</option>
        <option value="future">Future dollars</option>
      </select>}
    </div>}
    {!future && setAnnualRate && files[0].as_of !== files[1].as_of && <label className="price-basis-input">Align prices with annual inflation between file dates (%)
      <input aria-label="Assumed annual inflation between file dates" type="number" min="-99.99" max="100" step="0.01" value={annualRate}
        placeholder="Enter rate" onChange={e=>setAnnualRate(e.target.value)}/></label>}
    <div className="plot-basis"><small>{mode==="Super balance" ? "Year-end balances" : mode==="Funding" ? "Annual spending by source" : mode==="Shortfall" ? "Annual spending shortfall" : "Annual budget by period"}</small><small>{chartMode==="none"?"AUD · 0% inflation":currentPrices ? shortDate(basis.date)+" prices · AUD" :
      future ? "Nominal AUD by retirement year" : "Enter an inflation rate to compare both files on one scale."}</small>
      {reports.every(r=>r?.rows.length) && !sharedStart && <small>{future ?
        "Different retirement dates. Each year starts from the respective retirement date. Future dollars are not adjusted to a common date." :
        "Retirement starts on different dates. Years count from each start date."}</small>}</div>
    {years>0 && (comparable||future) && <RetirementChart {...{series,files,mode,selected,years,events}} select={setYear}/>}
    <div className="year-selector">
      <label>Retirement year <select aria-label="Retirement year" value={selected} disabled={!years} onChange={e=>setYear(Number(e.target.value))}>
        {Array.from({length:years || 1},(_,i)=><option key={i} value={years ? i+1 : selected}>{years ? yearLabel(i+1) : selected}</option>)}
      </select></label>
      <YearShortcuts {...{series,selected,mode,events}} select={setYear}/>
    </div>
    {mode==="Super balance" && files.length===2 ? <SuperBalanceSummary {...{files,entries,selected,comparable,events}}/> :
    fixedMode && mode!=="Funding" ? <div className="funding-columns" style={{"--columns":files.length}}>
      {entries.map((entry,i)=>{
        const key=mode==="Shortfall"?"gap":mode==="Super balance"?"balance":"budget";
        const age=entry && ageOn(files[i].planning.retirement.date_of_birth,entry.row.date);
        return <div key={files[i].id} className="funding-file"><strong>{files[i].name}</strong>
          <div className="year-total"><b>{entry?.[key]==null?"—":money(entry[key])}</b>
          <small>{entry ? [shortDate(entry.row.date),age!=null && "Age "+age].filter(Boolean).join(" · ") : "No figure for this year"}</small></div>
          {entry && mode==="Shortfall" && <small>Budget {money(entry.budget)} · Covered {money(entry.budget-entry.gap)}</small>}
          {entry?.draw!=null && mode==="Super balance" && <small>Withdrawn {money(entry.draw)}</small>}
        </div>;
      })}
    </div> : <>
    {left && right && comparable && <YearDifference {...{left,right,mode,selected}}/>}
    <div className="funding-columns" style={{"--columns":files.length}}>
      {files.map((file,i)=><Details key={file.id} {...{file,selected,visibleParts,showCovered}} entry={entries[i]} report={reports[i]} aligned={comparable || future}/>)}
    </div>
    </>}
  </section>;
}

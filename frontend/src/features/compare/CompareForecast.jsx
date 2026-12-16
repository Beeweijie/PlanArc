import React, { useState } from "react";
import { DateChart } from "../../shared/DateChart";
import { money, shortDate } from "../../shared/format";

const measures = {worth:"Net worth", cash:"Liquid cash", debt:"Outstanding debt", super:"Superannuation"};
const groupKeys = {cash:"Cash", debt:"Loan", super:"Super"};
export function CompareForecast({files, results, positions, metric, onMetric, date:inspect, onDate:setInspect}) {
  const [localMeasure, setLocalMeasure] = useState("worth");
  const measure = Object.keys(measures).find(k=>measures[k]===metric)||localMeasure;
  const setMeasure = k=>{setLocalMeasure(k);onMetric?.(measures[k])};
  const series = files.map((f,i) => {
    if (f.kind === "Plan") return results[i]?.trend || [];
    const value = measure === "worth" ? positions[i].worth : positions[i].groups.find(g => g.key === groupKeys[measure]).value;
    return f.as_of ? [{date:f.as_of, [measure]:value}] : [];
  });
  const dates = [...new Set(series.flatMap(rows => rows.map(r => r.date)))].sort();
  const date = dates.includes(inspect) ? inspect : dates.at(-1);
  const lines=series.map((rows,i)=>({rows,key:measure,label:(i ? "Right · " : "Left · ")+files[i].name,
    color:i ? "#375e85" : "#266049",style:i ? "dash" : "solid",observed:files[i].kind==="Actual"}));
  const same = series[0].length>1 && series[0].length===series[1].length && series[0].every((r,i)=>
    r.date===series[1][i].date && r[measure]!=null && series[1][i][measure]!=null &&
    Number(r[measure])===Number(series[1][i][measure]));
  return <div className="cmp-forecast">
    <div className="cmp-forecast-controls">
      <label>Forecast measure <select value={measure} onChange={e => setMeasure(e.target.value)}>
        {Object.entries(measures).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      {!!dates.length && <label>Inspect date <select value={date} onChange={e => setInspect(e.target.value)}>
        {dates.map(d => <option key={d} value={d}>{shortDate(d)}</option>)}</select></label>}
    </div>
    <DateChart series={same ? [{...lines[0],label:"Both files · identical "+measures[measure].toLowerCase()}] : lines} dates={dates} label={measures[measure]} date={date} onSelect={setInspect}/>
    <div className="cmp-forecast-readout">{series.map((rows,i) => {
      const point = rows.find(r => r.date === date);
      const value = point?.[measure];
      return <div key={i}><span className={"cmp-legend side-" + i}>{i ? "Right" : "Left"} · {files[i].name} · {files[i].kind === "Plan" ? "Forecast" : "Actual"}</span>
        <strong>{!point ? "No figure on this date" : value == null ? "Pending" : money(value)}</strong></div>;
    })}</div>
    {series.some(rows => rows.some(p => p[measure] == null)) && <p className="cmp-chart-note">Gaps mark unconfirmed values. Review the file’s balances and forecast assumptions.</p>}
  </div>;
}

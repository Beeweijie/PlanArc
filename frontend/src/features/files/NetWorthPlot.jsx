import React from "react";
import { DateChart } from "../../shared/DateChart";

export const pointKey = p => (p.file_id ? "actual-" : "forecast-") + p.date;

export function NetWorthPlot({actuals,projection,benchmark,selected,inspect,primary,forecastLabel,adjusted}) {
  const {key,label} = primary;
  const points=[...actuals,...projection];
  const dates=[...new Set(points.map(p=>p.date))].sort();
  const included = new Set(dates);
  const series = [
    {rows:actuals,key,label:"Actual",color:"#266049",observed:true},
    {rows:benchmark.filter(p=>included.has(p.date)),key,label:"Baseline",color:"#87632d",style:"dot"},
    {rows:projection,key,label:forecastLabel,color:"#3066a0",style:"dash"},
    ...(adjusted ? [{rows:projection,key:"real_"+key,label:"After inflation",color:"#855f99",style:"dot"}] : []),
  ];
  return <DateChart {...{series,dates,label}} date={selected.date}
    boundary={projection.length ? actuals.at(-1)?.date : null}
    onSelect={day=>inspect(pointKey(points.find(p=>p.date===day)))}/>;
}

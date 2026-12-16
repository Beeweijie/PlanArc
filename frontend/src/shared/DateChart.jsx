import React, { useState } from "react";
import { Chart, ChartKey } from "./Chart";
import { moneyAxis } from "./chartMath";
import { money, shortDate } from "./format";
import { linePath } from "./linePath";

const time = date => Date.parse(date+"T00:00:00Z");
const month = new Intl.DateTimeFormat("en-AU",{month:"short", year:"numeric", timeZone:"UTC"});

function dateTicks(dates,x,gap,caption) {
  if(dates.length===1) return [0];
  const last = dates.length-1;
  const result=[0];
  for(let i=1;i<last;i++){
    if(caption(i)!==caption(result.at(-1)) && caption(i)!==caption(last) && x(i)-x(result.at(-1))>=gap && x(last)-x(i)>=gap) result.push(i);
  }
  result.push(last);
  return result;
}

// Keep irregular reviews at their actual dates. Never fill missing measurements.
export function DateChart({series, dates, label, date, onSelect, boundary}) {
  const [hover,setHover] = useState(null);
  const data = series.filter(s=>s.rows.some(r=>r[s.key]!=null));
  const amounts = data.flatMap(s=>s.rows.map(r=>r[s.key])).filter(v=>v!=null).map(Number);
  const recordedOnly = data.length===1 && data[0].observed;
  const axis = moneyAxis(amounts,{zero:recordedOnly});
  if(!axis) return <p className="plot-note">No confirmed {label.toLowerCase()} amounts in this period.</p>;
  if(dates.length===1) return <p className="plot-note">One date available · {shortDate(dates[0])}</p>;
  if(new Set(amounts).size===1 && data.every(s=>s.rows.every(r=>r[s.key]!=null)) && amounts.length>=dates.length)
    return <p className="plot-note">{label} stays at {money(amounts[0])} across the available dates.</p>;
  const positions=dates.map(time);
  const byDay = new Map(dates.map((d,i)=>[d,i]));
  const close = dates[0].slice(0,7)===dates.at(-1).slice(0,7);
  const annual = positions.at(-1)-positions[0] > 9*365*86400000;
  const gap = close ? 104 : annual ? 65 : 94;
  const caption = i=>close ? shortDate(dates[i]) : annual ? dates[i].slice(0,4) : month.format(positions[i]);
  return <>
    <ChartKey items={data.map(s=>[s.label,s.color,recordedOnly ? "" : s.style || "solid"])}/>
    <Chart positions={positions} inset={recordedOnly ? 14 : 0} tick={caption} ticks={(x)=>dateTicks(dates,x,gap,caption)} gap={gap}
      label={label+" in AUD · "+shortDate(dates[0])+" to "+shortDate(dates.at(-1))}
      selected={byDay.get(date) ?? 0} onSelect={i=>onSelect(dates[i])} axis={axis}
      hover={hover} onHover={setHover} height={256}
      tooltip={i=><><b>{shortDate(dates[i])}</b>{data.map(s=>{
        const r=s.rows.find(row=>row.date===dates[i]);
        return r && <div key={s.label}><span>{s.label}</span><b>{r[s.key]==null ? "Pending" : money(r[s.key])}</b></div>;
      })}</>}>
      {({x,y,top,bottom,right,active})=>{
        const px = day => x(byDay.get(day));
        const marker = boundary && byDay.has(boundary) ? px(boundary) : null;
        return <>
          {marker!=null && marker<right && <rect x={marker} y={top} width={right-marker} height={bottom-top} fill="#43836a0d"/>}
          <line x1={x(active)} x2={x(active)} y1={top} y2={bottom} stroke="#688578" strokeDasharray="3 4"/>
          {data.map(({rows,key,label:seriesName,color,style,observed})=>
            <g key={seriesName} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round">
              {!recordedOnly && <path d={linePath(rows,key,px,y)} strokeLinecap="round"
                strokeDasharray={style==="dash" ? "7 5" : style==="dot" ? "1 5" : undefined}/>}
              {rows.map((r,j)=>{
                if(r[key]==null) return null;
                const selected=r.date===dates[active];
                const cx=px(r.date), cy=y(r[key]);
                if(recordedOnly){
                  const room = Math.min(j ? cx-px(rows[j-1].date) : Infinity, j+1<rows.length ? px(rows[j+1].date)-cx : Infinity);
                  const width = Math.min(20,room*.65);
                  return <rect key={r.date} x={cx-width/2} y={Math.min(cy,y(0))} width={width}
                    height={Math.abs(cy-y(0))} fill={color} stroke="none" opacity={selected ? 1 : .7}/>;
                }
                return (observed || selected || rows[j-1]?.[key]==null || rows[j+1]?.[key]==null) &&
                  <circle key={r.date} cx={cx} cy={cy} r={selected ? 4.5 : 3} fill={observed ? color : "white"} strokeWidth={2}/>;
              })}
            </g>)}
        </>;
      }}
    </Chart>
  </>;
}

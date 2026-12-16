import React from "react";
import {Chart, ChartKey} from "../../shared/Chart";
import {ageOn, money, shortDate} from "../../shared/format";
import "./super-balance.css";

const colors=["#1a6649","#315f9c"];
const display=n=>n==null?"—":money(n);

function strategyNames(files) {
  const names=files.map(file=>{
    const draw=file.planning?.retirement?.annual_super_draw;
    return draw==null ? "As needed" : money(draw)+" a year";
  });
  return files.length===2 && files.every(f=>f.planning?.retirement) && names[0]!==names[1] ? names : files.map(file=>file.name);
}

function EventLabels({events,x,y,top,left,right,series}) {
  const placed=[];
  // Keep the first spending change and crossing visible even on a dense time series.
  const candidates=["goal","cross","depleted","pension","payment","end"].map(kind=>events.find(e=>e.kind===kind));
  for(const event of candidates) {
    if(!event || placed.length===2)continue;
    const i=event.year-1, px=x(i);
    const text=event.amount!=null ? event.label+" · "+money(event.amount) : "Year "+event.year+" · "+event.label;
    const width=text.length*8;
    const start=Math.max(left,Math.min(px,right-width));
    if(width>right-left || placed.some(p=>p.start+p.width+15>start && p.start<start+width+15))continue;
    const points=series.map(rows=>rows[i]?.balance).filter(v=>v!=null);
    if(points.length)placed.push({start,width,px,text,end:y(Math.max(...points))});
  }
  return placed.map(({start,px,text,end})=><g key={text}>
    <text className="super-event" x={start} y={top-24}>{text}</text>
    <line x1={px} x2={px} y1={top-16} y2={end-6} stroke="#7c9486" strokeDasharray="3 3"/>
  </g>);
}

function EndLabels({shown,x,y,top,bottom}) {
  const labels=shown.map(({rows,i})=>({i,value:rows.at(-1).balance,px:x(rows.length-1),py:y(rows.at(-1).balance)}))
    .sort((a,b)=>a.py-b.py);
  const close=labels.length===2 && labels[1].py-labels[0].py<21 && labels[0].px===labels[1].px;
  const middle=close ? Math.max(top+10,Math.min(bottom-10,(labels[0].py+labels[1].py)/2)) : 0;
  return labels.map(({i,value,px,py},j)=>{
    const shorter=labels.some(label=>label.px>px);
    const ty=shorter ? (py<top+23?py+17:py-16) : close ? middle+(j?11:-11) : py;
    return <g key={i}>
      <circle cx={px} cy={py} r="3.6" fill={colors[i]}/>
      {!shorter&&<path d={`M${px} ${py} L${px+8} ${ty}`} stroke={colors[i]} fill="none"/>}
      <text x={shorter?px:px+12} y={ty+5} stroke="white" strokeWidth="4" paintOrder="stroke"
        style={{fill:colors[i],fontWeight:700}}>{money(value)}</text>
    </g>;
  });
}

export function SuperBalanceChart({files,series,events,axis,controls}) {
  const shown=series.map((rows,i)=>({rows,i})).filter(({rows})=>rows[0]?.balance!=null);
  const sameOpening=shown.length===2 && shown[0].rows[0].opening===shown[1].rows[0].opening;
  const names=strategyNames(files);
  const annotate=events.some(e=>e.kind!=="final");
  const gutter=Math.max(90,...shown.map(({rows})=>money(rows.at(-1).balance).length*9+24));
  return <div className="super-chart">
    <div className="super-legend">
      <ChartKey items={shown.map(({i,rows})=>[names[i]+(sameOpening?"":" · opens at "+money(rows[0].opening)),colors[i],i?"dash":"solid"])}/>
      {sameOpening&&<span>Both open at {money(shown[0].rows[0].opening)}</span>}
    </div>
    <Chart {...controls} axis={axis} height={annotate?284:248} gap={76}
      topGutter={annotate?48:14} rightGutter={gutter} keyboard
      label="Closing Super balance by retirement year in AUD"
      tooltip={j=><><b>Year {j+1}</b>{shown.map(({rows,i})=><div key={i}>
        <span>{names[i]}</span><b>{rows[j]?display(rows[j].balance):"Outside projection"}</b>
      </div>)}</>}>
      {({x,y,top,bottom,left,right,active})=><>
        {annotate&&<EventLabels {...{events,x,y,top,left,right,series}}/>}
        <line x1={x(active)} x2={x(active)} y1={top} y2={bottom} stroke="#526f5e" strokeDasharray="3 4"/>
        {shown.map(({rows,i})=><polyline key={i} points={rows.map((r,j)=>x(j)+","+y(r.balance)).join(" ")}
          fill="none" stroke={colors[i]} strokeWidth="3.2" strokeLinejoin="round" strokeDasharray={i?"8 5":undefined}/>)}
        <EndLabels {...{shown,x,y,top,bottom}}/>
        {shown.map(({rows,i})=>rows[active]&&<circle key={i} cx={x(active)} cy={y(rows[active].balance)}
          r={i?4.4:5.5} fill="white" stroke={colors[i]} strokeWidth="2.8"/>)}
      </>}
    </Chart>
  </div>;
}

function yearNote(entries,events,year) {
  const active=events.filter(e=>e.year===year);
  const goals=active.filter(e=>e.kind==="goal");
  const text=goals.map(goal=>goal.label+(goal.amount!=null?" · "+money(goal.amount):"")+".");
  if(active.some(e=>e.kind==="cross"))text.push("The two Super balances have changed order.");
  entries.forEach((entry,i)=>{
    if(!entry)return;
    const side=i?"Right":"Left";
    if(goals.length&&entry.other_funds>0)text.push(side+" uses "+money(entry.other_funds)+" from other funds and cash toward the "+money(entry.budget)+" budget.");
    if(entry.draw!=null && entry.draw-entry.super>=0.5)
      text.push(side+" withdraws "+money(entry.draw)+" from Super and uses "+money(entry.super)+" for spending.");
  });
  if(active.some(e=>e.kind==="final"||e.kind==="cross"))
    text.push("Super balances exclude carried cash and other investments.");
  return text.join(" ");
}

export function SuperBalanceSummary({files,entries,selected,comparable,events}) {
  const names=strategyNames(files);
  const dates=entries.map((entry,i)=>{
    if(!entry)return "Outside projection";
    const date=entry.row.date, age=ageOn(files[i].planning?.retirement?.date_of_birth,date);
    return (age==null?"":"Age "+age+" · ")+shortDate(date);
  });
  const sameDate=dates[0]===dates[1];
  const note=yearNote(entries,events,selected);
  return <div className="super-summary" aria-live="polite">
    <table aria-label={"Super balances and withdrawals in retirement year "+selected}>
      <thead><tr><th scope="col">{sameDate?dates[0]:"Year "+selected}</th>
        {names.map((name,i)=><th scope="col" key={files[i].id} style={{color:colors[i]}}>
          {name}{!sameDate&&<small>{dates[i]}</small>}</th>)}
        <th scope="col">Right − left</th></tr></thead>
      <tbody>{[["Closing Super balance","balance"],["Withdrawn from Super","draw"],
        ["Super used for spending","super"],["Cash carried forward","carried"]].map(([label,key])=>{
          const [a,b]=entries.map(entry=>entry?.[key]);
          const diff=comparable&&a!=null&&b!=null ? Math.round((b-a)*100)/100 : null;
          return <tr key={key}><th scope="row">{label}</th><td>{display(a)}</td><td>{display(b)}</td>
            <td>{diff>=0.5?"+":""}{display(diff)}</td></tr>;
        })}</tbody>
    </table>
    {note&&<p><strong>Year {selected}</strong> {note}</p>}
  </div>;
}

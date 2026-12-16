import React, { useId, useState } from "react";
import { Chart, ChartKey } from "../../shared/Chart";
import { budgetPeriods, moneyAxis } from "../../shared/chartMath";
import { money } from "../../shared/format";

import { parts } from "./retirementSeries";
import { SuperBalanceChart } from "./SuperBalance";
const sides = ["#1a6649","#315f9c"];

function Stacks({rows, axis, controls, name, multiple, goal, annotate}) {
  const hatch = useId();
  const extra=annotate?28:0;
  return <Chart {...controls} axis={axis} height={(multiple ? 190 : 230)+extra} topGutter={13+extra} columns
    label={name+" · annual spending by funding source and unfunded shortfall in AUD"}
    tooltip={i=>rows[i] ? <><b>Year {i+1} · {money(rows[i].budget)}</b>
      {parts.map(([key,label])=>rows[i][key]>0 && <div key={key}><span>{label}</span><b>{money(rows[i][key])}</b></div>)}</> : "Outside projection"}>
    {({x,y,step,top,bottom,left,right,active})=><>
      <defs><pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse">
        <rect width="6" height="6" fill="#fce3db"/><path d="M-1 1L1 -1M0 6L6 0M5 7L7 5" stroke="#b14638" strokeWidth="2"/>
      </pattern></defs>
      {rows.map((r,i)=>{
        let total = 0;
        const width = Math.min(56,step*.77);
        return <g key={i}>
          {parts.map(([key,,color])=>{
            const base = total;
            total += r[key];
            return r[key]>0 && <rect key={key} x={x(i)-width/2} y={y(total)}
              width={width} height={y(base)-y(total)} fill={key==="gap" ? "url(#"+hatch+")" : color}/>;
          })}
        </g>;
      })}
      {goal&&<GoalLabel {...{goal,x,y,left,right,rows}}/>}
      <Marker {...{active,x,step,top,bottom}}/>
    </>}
  </Chart>;
}

function GoalLabel({goal,x,y,left,right,rows}) {
  const i=goal.year-1, px=x(i);
  const label="Yr "+goal.year+" · "+goal.label+(goal.amount==null?"":" · "+money(goal.amount));
  const limit=Math.floor((right-left)/8);
  const title=label.length>limit?label.slice(0,limit-1)+"…":label;
  return <g>
    <text x={Math.max(left,Math.min(px,right-title.length*8))} y="17" style={{fill:"#2a4738",fontWeight:600}}>{title}</text>
    <line x1={px} x2={px} y1="22" y2={y(rows[i].budget)-4} stroke="#7c9486" strokeDasharray="3 3"/>
  </g>;
}

function Marker({active,x,step,top,bottom}) {
  const cx=x(active), half=Math.min(33,step*.48);
  return <g>
    <path d={"M"+(cx-5)+" "+(top-11)+"h10l-5 6Z"} fill="#193d31"/>
    <rect x={cx-half} y={bottom+1} width={half*2} height="3" fill="#193d31"/>
  </g>;
}

function PeriodBudget({periods,files,selected,select}) {
  const max = Math.max(...periods.flatMap(p=>p.amounts));
  return <div className="period-budget">
    {files.length>1 && <ChartKey items={files.map((f,i)=>[f.name,sides[i]])}/>}
    {periods.map(({start,end,amounts})=><button key={start}
      aria-pressed={start<=selected && end>=selected} onClick={()=>select(start)}>
      <strong>{start===end ? "Year "+start : "Years "+start+"–"+end}</strong>
      <span className="period-values">{amounts.map((v,i)=><span key={i} aria-label={files[i].name+" · "+(v==null ? "Outside projection" : money(v/100))}>
        <span className="period-track">{v!=null && <i style={{width:(v/max*100)+"%",background:sides[i]}}/>}</span>
        <b>{v==null ? "Outside projection" : money(v/100)}</b>
      </span>)}</span>
    </button>)}
  </div>;
}

function Overlay({mode, series, files, controls, axis}) {
  const key = mode==="Shortfall" ? "gap" : "budget";
  const shown = series.map((rows,i)=>({rows,i})).filter(({rows})=>rows.some(r=>r[key]!=null));
  return <>
    <ChartKey items={shown.map(({i})=>[files[i].name,sides[i]])}/>
    <Chart {...controls} columns axis={axis}
      label={mode==="Shortfall" ? "Annual spending shortfall by year in AUD" : "Annual spending budgets by year in AUD"}
      tooltip={j=><><b>Year {j+1}</b>{shown.map(({rows,i})=><div key={i}>
        <span>{files[i].name}</span><b>{rows[j] ? money(rows[j][key]) : "Outside projection"}</b>
      </div>)}</>}>
      {({x,y,step,top,bottom,active})=><>
        {shown.map(({rows,i},k)=>rows.map((r,j)=>{
          const group = Math.min(step*.8,56), width=group/shown.length;
          return <rect key={i+"-"+j} x={x(j)-group/2+width*k} width={width*.95} y={y(r[key])}
            height={y(0)-y(r[key])} fill={sides[i]}/>;
        }))}
        <Marker {...{active,x,step,top,bottom}}/>
      </>}
    </Chart>
  </>;
}

export function RetirementChart({series, files, mode, selected, select, years,events=[]}) {
  const [hover, setHover] = useState(null);
  const multiple=files.length>1;
  const superView = mode==="Super balance";
  const metric=r=>superView ? r.balance : mode==="Shortfall" ? r.gap : r.budget;
  const axis = moneyAxis(series.flatMap(rows=>rows.map(metric)),{zero:true,steps:superView?5:4});
  const controls = {positions:Array.from({length:years},(_,i)=>i), selected:selected-1,
    tick:i=>"Yr "+(i+1), gap:63, onSelect:i=>select(i+1), hover, onHover:setHover};
  if (!axis || !series.some(rows=>rows.some(r=>metric(r)>0))) return <p className="plot-note">{superView ?
    "No positive year-end Super balances. Check the selected Super accounts and withdrawals." :
    mode==="Shortfall" ? "No spending shortfall in the available projection years." : "No spending in these years."}</p>;
  if(superView)return <SuperBalanceChart {...{series,files,events,axis,controls}}/>;
  if(mode==="Budget"){
    const periods = budgetPeriods(series,years);
    if(periods.length<=6 && periods.some(p=>p.end>p.start))
      return <PeriodBudget {...{periods,files,selected,select}}/>;
  }
  if (mode!=="Funding") return <Overlay {...{mode,series,files,controls,axis}}/>;
  const visible = parts.filter(([key])=>series.some(rows=>rows.some(row=>row[key]>0)));
  const goals=events.filter(e=>e.kind==="goal");
  return <>
    <ChartKey items={visible.map(([,label,color,style])=>[label,color,style])}/>
    <div className="funding-plots" style={{"--columns":files.length}}>
      {files.map((file,i)=><div key={file.id}>
        {multiple && <strong>{file.name}</strong>}
        {series[i].length ? <Stacks rows={series[i]} name={file.name} {...{axis,multiple,controls}}
          annotate={goals.length>0} goal={goals.find(e=>e.side==null || e.side===i)}/> :
          <p className="plot-note">No projection available.</p>}
      </div>)}
    </div>
  </>;
}

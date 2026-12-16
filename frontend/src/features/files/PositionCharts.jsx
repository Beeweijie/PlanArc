import React, { useState } from "react";
import { Icon } from "../../shared/ui";
import { money } from "../../shared/format";
import { positionAmount } from "./financialPosition";
import "./position-charts.css";

const colors = {Cash:"#2b897d","Term deposit":"#9879af", Property:"#245c47", Investments:"#d69a46",
  Super:"#477bb3", "Other asset":"#b26b54"};
const percent = n => n>0 && n<.0005 ? "<0.1%" : (n*100).toFixed(1)+"%";

// Drawing each arc explicitly avoids a doubled stroke at the twelve o'clock seam.
function arc(start,size) {
  const xy = n => [100+83*Math.sin(n*Math.PI/50),100-83*Math.cos(n*Math.PI/50)].join(" ");
  return "M"+xy(start)+" A83 83 0 "+(size>50 ? 1 : 0)+" 1 "+xy(start+size);
}

export function AssetMix({items,total,navigate,showShares=true,ranked=false}) {
  const [focus,setFocus] = useState("");
  const sorted = [...items].sort((a,b)=>(b.value ?? -Infinity)-(a.value ?? -Infinity));
  const comparable = total>0 && sorted.every(item=>item.value!=null && item.value>=0) &&
    Math.abs(sorted.reduce((sum,item)=>sum+item.value,0)-total)<.01;
  const ring = !ranked && showShares && comparable && sorted.filter(r=>r.value>0).length>1;
  const target = ring && sorted.find(item=>item.id===focus && item.value>0);
  let end = 0;
  const segments=sorted.map(item=>{
    const start=end;
    const size=comparable ? item.value/total*100 : 0;
    end+=size;
    return {...item,start,size,color:colors[item.key]};
  });
  if(!items.length) return null;
  return <div className="asset-composition">
    <div className={"asset-layout"+(ring ? " has-mix" : "")}>
      {ring && <div className="mix-graphic">
        <svg viewBox="0 0 200 200" role="img" aria-label={"Asset allocation · "+money(total)+" recorded assets"}>
          {segments.filter(r=>r.size>0).map(({id,label,value,size,start,color})=>
            <path key={id} d={arc(start,size)} fill="none" stroke={color}
              strokeWidth={target?.id===id ? 29 : 23} opacity={!target || id===focus ? 1 : .48}
              onPointerEnter={()=>setFocus(id)} onPointerLeave={()=>setFocus("")} onClick={()=>navigate(id)}>
              <title>{label+" · "+money(value)+" · "+percent(value/total)}</title></path>)}
        </svg>
        <div><span>{target ? target.label : "Total assets"}</span><b>{money(target ? target.value : total)}</b></div>
      </div>}
      <div className={"mix-list"+(ranked ? " ranked" : "")}>
        {segments.map(({id,label,value,color})=><button key={id} onPointerEnter={()=>setFocus(id)} onPointerLeave={()=>setFocus("")}
          onFocus={()=>setFocus(id)} onBlur={()=>setFocus("")} data-current={target?.id===id} onClick={()=>navigate(id)}>
          {ring && <i style={{background:color}}/>}<span>{label}</span>
          {ranked && comparable && <span aria-hidden="true" className="rank-track"><i style={{width:value/total*100+"%"}}/></span>}
          {showShares && comparable && <small>{percent(value/total)}</small>}
          <b>{positionAmount(value)}</b><Icon name="chevron" size={13}/>
        </button>)}
        {!ring && <div className="mix-total">Recorded assets <b>{positionAmount(total)}</b></div>}
      </div>
    </div>
    {showShares && !comparable && total!==0 && <p className="plot-note">{sorted.some(r=>r.value<0)
      ? "Percentage shares are unavailable for negative balances." : "Complete the asset balances to see their shares."}</p>}
  </div>;
}

export function BalanceBridge({income,expense,surplus,navigate,position=false}) {
  const ready = [income,expense,surplus].every(v=>v!=null);
  const low = ready ? Math.min(income,surplus,0) : 0;
  const high = ready ? Math.max(income,surplus,0) : 0;
  const toHeight = n => (n-low)/(high-low)*100+"%";
  const bars = [
    [position ? "Assets" : "Income",0,income,income,"income"],
    [position ? "Debt" : "Expenses",income,surplus,expense,"expenses"],
    [position ? "Net worth" : surplus<0 ? "Deficit" : "Surplus",0,surplus,surplus],
  ];
  return <div className="monthly-bridge">
    {high>low && <div className="flow-waterfall" role="img" aria-label={bars.map(([label,,,v])=>label+" "+money(v)).join(", ")}>
      <div className="flow-origin" style={{bottom:toHeight(0)}}/>
      {bars.map(([label,a,b,,to],i)=><div key={label} className="waterfall-column">
        <i style={{bottom:toHeight(Math.min(a,b)),height:Math.abs(b-a)/(high-low)*100+"%",
          background:i===0 ? "#477bb3" : i===1 ? "#d69a46" : surplus<0 ? "#b14638" : "#267461"}}/>
        {to && <span style={{bottom:toHeight(b)}}/>}
      </div>)}
    </div>}
    <div className="flow-caption">{bars.map(([label,,,value,to])=>{
      const content=<><span>{label}{to && navigate && <Icon name="chevron" size={12}/>}</span><b>{value==null ? "Pending" : money(value)}</b></>;
      return to && navigate ? <button key={label} onClick={()=>navigate(to)}>{content}</button> :
        <div key={label} className={!to && surplus<0 ? "negative" : ""}>{content}</div>;
    })}</div>
    {!ready && !position && <p className="plot-note">Confirm income and expenses to see the monthly balance.</p>}
  </div>;
}

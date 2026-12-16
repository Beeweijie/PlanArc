import React, { useLayoutEffect, useRef, useState } from "react";
import { nearestIndex, tickIndices } from "./chartMath";
import "./charts.css";

// Explicit pixel dimensions keep the labels legible when the budget editor opens.
export function Chart({axis, label, positions, tick, height:preferredHeight=236, gap=64, columns=false, inset=0,
  selected, onSelect, hover, onHover, children, tooltip, ticks, topGutter=13, rightGutter, keyboard=false}) {
  const box = useRef(null);
  const [size, setSize] = useState({width:600,height:0});
  useLayoutEffect(() => {
    const node = box.current;
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const n = positions.length;
  const w = Math.max(Math.floor(size.width),220);
  const height = size.height || preferredHeight;
  const left = Math.max(...axis.ticks.map(v => axis.label(v).length))*8 + 14;
  const right = w-(rightGutter??(ticks ? 12 : 20)), top=topGutter, bottom=height-31;
  const span = right-left;
  const step = span/n;
  const x = i => columns || n===1 ? left + step*(i+.5) :
    left + inset + (positions[i]-positions[0])/(positions.at(-1)-positions[0])*(span-inset*2);
  const y = v => bottom-(v-axis.low)/(axis.high-axis.low)*(bottom-top);
  const active = hover != null && hover < n ? hover : selected;
  const indexAt = event => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX-bounds.left)*w/bounds.width;
    return nearestIndex(positions.map((_,i)=>x(i)), px);
  };
  const labels = ticks ? ticks(x) : tickIndices(n,span,gap);
  const navigation = keyboard ? {
    role:"slider", tabIndex:0, "aria-valuemin":1, "aria-valuemax":n,
    "aria-valuenow":selected+1, "aria-valuetext":tick(selected),
    onKeyDown:e=>{
      const index={Home:0,End:n-1,ArrowLeft:selected-1,ArrowRight:selected+1,ArrowUp:selected+1,ArrowDown:selected-1}[e.key];
      if(index==null)return;
      e.preventDefault();
      onHover(null);
      onSelect(Math.min(n-1,Math.max(0,index)));
    }
  } : {role:"img"};
  return <div className="data-plot" ref={box}>
    <svg style={{height:preferredHeight}} viewBox={"0 0 "+w+" "+height} {...navigation} aria-label={label}
      onPointerMove={e => {if (e.pointerType!=="touch") onHover(indexAt(e));}}
      onPointerLeave={()=>onHover(null)} onClick={e=>{onSelect(indexAt(e));onHover(null);}}>
      {axis.ticks.map(v => <g key={v}>
        <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={v===0 ? "#acbcb5" : "#dfe6e3"}/>
        <text x={left-9} y={y(v)+4} textAnchor="end">{axis.label(v)}</text>
      </g>)}
      {children({x,y,step,top,bottom,left,right,active})}
      {labels.map(i => <text key={i} x={x(i)} y={height-9}
        textAnchor={ticks ? (i===0 ? "start" : i===n-1 ? "end" : "middle") : "middle"}>{tick(i)}</text>)}
    </svg>
    {hover != null && hover<n && tooltip && <div className="plot-tip"
      style={{left:Math.min(w-108,Math.max(108,x(hover)))}}>{tooltip(hover)}</div>}
  </div>;
}

export function ChartKey({items}) {
  return <div className="data-key">{items.map(([label,color,style],i)=><span key={i}>
    <i className={style || ""} style={{color}}/>{label}</span>)}</div>;
}

import React, {useEffect, useRef, useState} from "react";
import {arrange, comparison, ids, modes, money, sections, validLayout} from "./comparisonModel";
import {ComparisonSection} from "./ComparisonSection";
import {ChartPrices} from "../planning/YearFunding";
import "./section-layout.css";

function load(key){
  try{
    const saved=JSON.parse(localStorage.getItem(key));
    if(validLayout(saved?.layout))return saved.layout;
  }catch{/* Storage is optional. */}
  return null;
}

function Overview({model,files}){
  const pending=ids.filter(id=>model.statuses[id]==="Pending");
  const retirement=model.hasRet&&(["gap","budget","fund","super"].some(k=>model.changed.includes(k))||!model.changed.length);
  return <div className="cmp-overview">
    <div className="cmp-toolbar">
      {!model.one&&!model.both&&files[0].as_of!==files[1].as_of&&<span>Actuals at different dates</span>}
      {model.both&&!model.aligned&&<span>Forecast end dates differ or are pending</span>}
      {retirement?<><span>Super ends <b>{model.milestones.super}</b></span>
        <span>First shortfall <b>{model.milestones.gap}</b></span></>:<>
        <span>Opening net worth <b>{model.positions.map(p=>money(p.worth)).join(" → ")}</b></span>
        <span>Remaining / mo <b>{model.rows.cash.at(-1).values.map(money).join(" → ")}</b></span>
      </>}
      {pending.length>0&&<span className="cmp-warn">Pending · {pending.map(k=>sections[k]).join(", ")}</span>}
    </div>
  </div>;
}

function Manager({model,layout,toggle,done,update}){
  return <section className="panel cmp-manager">
    <div className="cmp-toolbar"><h3>Visible sections</h3>
      <button className="link" onClick={()=>update({visible:layout.order})}>Show all</button>
      <button className="link" onClick={done}>Done</button></div>
    <div className="cmp-groups">{["Changed","Review","Unchanged","Pending","Plan only","Not applicable"].map(status=>{
      const members=ids.filter(id=>model.statuses[id]===status);
      return members.length>0&&<div key={status}><b>{status} · {members.length}</b>
        {members.map(id=><label key={id}><input type="checkbox" checked={layout.visible.includes(id)} onChange={()=>toggle(id)}/>{sections[id]}</label>)}
      </div>;
    })}</div>
  </section>;
}

function Layout({model,layout,update,manager,setManager,...props}){
  const drag=useRef(null);
  const [mark,setMark]=useState(null);
  const [full,setFull]=useState(null);
  const [blocked,setBlocked]=useState(null);
  useEffect(()=>{
    const sync=()=>setFull(document.fullscreenElement?.dataset.section);
    document.addEventListener("fullscreenchange",sync);
    return ()=>document.removeEventListener("fullscreenchange",sync);
  },[]);
  async function present(e,id){
    setBlocked(null);
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await e.currentTarget.closest("section").requestFullscreen();
    }catch{setBlocked(id)}
  }
  const ordered=layout.order.filter(k=>layout.visible.includes(k));
  const toggle=id=>{
    const remove=ordered.includes(id);
    update({visible:remove?ordered.filter(k=>k!==id):[...ordered,id]});
  };
  function move(id,target,after){
    if(!target||id===target)return;
    const order=layout.order.filter(k=>k!==id);
    order.splice(order.indexOf(target)+(after?1:0),0,id);
    update({order});
  }
  function destination(e){
    if(!drag.current)return null;
    const parent=e.currentTarget.closest(".cmp-list");
    const cards=Array.from(parent.children);
    const box=cards.find(c=>c.dataset.section===drag.current).getBoundingClientRect();
    if(e.clientY>=box.top&&e.clientY<=box.bottom)return null;
    const others=cards.filter(c=>c.dataset.section!==drag.current);
    if(!others.length)return null;
    const before=others.find(c=>{const r=c.getBoundingClientRect();return e.clientY<r.top+r.height/2});
    return {id:(before||others.at(-1)).dataset.section,after:!before};
  }
  function reset(){drag.current=null;setMark(null)}
  function grip(id,index){
    return <button className="cmp-grip" aria-label={"Move "+sections[id]} title="Drag to reorder or use the up and down arrow keys"
      aria-keyshortcuts="ArrowUp ArrowDown"
      onKeyDown={e=>{
        if(e.key==="Escape")reset();
        if(!["ArrowUp","ArrowDown"].includes(e.key))return;
        e.preventDefault();
        const down=e.key==="ArrowDown";
        move(id,ordered[index+(down?1:-1)],down);
      }}
      onPointerDown={e=>{if(e.button===0){drag.current=id;e.currentTarget.setPointerCapture(e.pointerId)}}}
      onPointerMove={e=>{if(drag.current)setMark(destination(e))}}
      onPointerUp={e=>{const dest=destination(e);if(dest)move(id,dest.id,dest.after);reset()}}
      onPointerCancel={reset} onLostPointerCapture={reset}>
      <svg width="14" height="18" aria-hidden="true">{[4,10].map(x=>[3,9,15].map(y=><circle key={x+"-"+y} cx={x} cy={y} r="1.5" fill="currentColor"/>))}</svg>
    </button>;
  }
  return <>
    {manager&&<Manager {...{model,layout,update,toggle}} done={()=>setManager(false)}/>}
    <div className="cmp-list">
      {ordered.map((id,index)=>{
        const open=layout.open.includes(id),status=model.statuses[id];
        return <section className="panel cmp-item" key={id} data-section={id} data-drop={mark?.id===id?(mark.after?"after":"before"):undefined}>
          <div className="cmp-item-head">
            {full!==id&&grip(id,index)}
            {full===id?<h3>{sections[id]}</h3>:<button className="cmp-item-toggle" aria-expanded={open} onClick={()=>update({open:open?layout.open.filter(k=>k!==id):[...layout.open,id]})}>
              <span aria-hidden="true">{open?"⌄":"›"}</span><b>{sections[id]}</b><small data-status={status}>{status}</small>
            </button>}
            <span className="cmp-item-info">{model.summaries[id]}</span>
            {blocked===id&&<span role="status">Full screen unavailable</span>}
            {open&&document.fullscreenEnabled&&status!=="Not applicable"&&(modes[id]||id==="forecast")&&
              <button className="cmp-present" onClick={e=>present(e,id)}>{full===id?"Exit full screen":"Full screen"}</button>}
            {full!==id&&<button className="cmp-hide" aria-label={"Hide "+sections[id]} onClick={()=>toggle(id)}>Hide</button>}
          </div>
          {open&&<div className="cmp-body"><ComparisonSection {...{id,model,layout,update,...props}}/></div>}
        </section>;
      })}
    </div>
    {!ordered.length&&<div className="panel cmp-empty">{model.changed.length?"All sections are hidden.":"No differences in the available results."} <button className="link" onClick={()=>setManager(true)}>Choose sections</button></div>}
  </>;
}

export function CompareResults({clientId,caseId,files,previews,drafts,chartMode,setChartMode,annualRate,setAnnualRate}){
  const storageKey="folio.compare.layout.v1."+JSON.stringify([clientId,caseId||""]);
  const [layout,setLayout]=useState(()=>load(storageKey));
  const [previous,remember]=useState(null);
  const [manager,setManager]=useState(false);
  const ready=previews.every(p=>!p.updating&&!p.error&&p.result);
  const results=previews.map(p=>p.result);
  const model=ready?comparison(files,results,chartMode==="base"?annualRate:0,chartMode==="future"):null;
  function update(patch){setLayout(old=>({...old,...patch}))}
  function reset(){
    remember(layout);
    setLayout(arrange(model));
    setManager(false);
  }
  // Only the first comparison in a case needs an initial layout.
  useEffect(()=>{
    if(!layout&&model)setLayout(arrange(model));
  },[layout,model]);
  useEffect(()=>{
    if(!layout)return;
    try{localStorage.setItem(storageKey,JSON.stringify({layout}))}catch{/* Still works in memory. */}
  },[layout,storageKey]);
  if(!ready||!layout)return <section className="panel cmp-empty" aria-live="polite">
    {previews.some(p=>p.error)?previews.map((p,i)=>p.error&&<p key={i} className="error">
      {i?"Right":"Left"} file · {p.error} {!p.inputError&&<button className="link" onClick={p.retry}>Retry</button>}</p>):"Updating comparison…"}
  </section>;
  const hidden=model.changed.filter(id=>!layout.visible.includes(id));
  const selection={year:layout.year||1,setYear:value=>update({year:value})};
  return <div id="comparison-results">
    <Overview {...{model,files}}/>
    <div className="cmp-toolbar cmp-controls">
      <ChartPrices value={chartMode} onChange={setChartMode}/>
      {chartMode==="base"&&files[0].as_of!==files[1].as_of&&<label>Inflation between dates (%)
        <input type="number" min="-99.99" max="100" step="0.01" value={annualRate}
          placeholder="Enter rate" onChange={e=>setAnnualRate(e.target.value)}/></label>}
      <span>{layout.visible.length} of {ids.length} sections</span>
      <div className="cmp-buttons">
        {previous&&<button className="link" onClick={()=>{setLayout(previous);remember(null)}}>Undo layout</button>}
        <button className="btn" aria-expanded={manager} onClick={()=>setManager(!manager)}>Manage sections</button>
        <button className="btn primary" onClick={reset}>Auto arrange</button>
      </div>
    </div>
    {hidden.length>0&&<div className="cmp-toolbar cmp-hidden" role="status">
      <span>{hidden.length} changed section{hidden.length>1?"s":""} hidden · {hidden.map(id=>sections[id]).join(", ")}</span>
      <button className="link" onClick={()=>update({visible:[...layout.visible,...hidden],order:[...layout.order.filter(k=>!hidden.includes(k)),...hidden]})}>Show changes</button>
    </div>}
    <Layout {...{model,files,results,clientId,drafts,selection,chartMode,annualRate,layout,update,manager,setManager}}/>
  </div>;
}

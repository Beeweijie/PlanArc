import React, {useState} from "react";
import { Icon } from "../../shared/ui";
import { shortDate } from "../../shared/format";
import { financialPosition } from "./financialPosition";
import { display, filePath, useVersionData } from "./VersionReview";
import { recentChanges, reviewItems, reviewSources, datedChanges } from "./actualReview";

const currency = new Intl.NumberFormat("en-AU",{style:"currency",currency:"AUD",minimumFractionDigits:0,maximumFractionDigits:2});
const money = value=>currency.format(value);

function changeValue(value,key) {
  if (value!=null && key.endsWith("/amount")) return money(value);
  if (value && key.endsWith("as_of")) return shortDate(value);
  if (value && typeof value==="object" && !Array.isArray(value)) return value.name || "Recorded";
  return display(value,key);
}

function Changes({client,file,previous,positions,groups,caseQuery="",setEdit,showHistory,openGroup}) {
  const [mode,setMode]=useState("version");
  const [all,setAll]=useState(false);
  const {data,error}=useVersionData(file.version>1?filePath(client,file)+"/versions"+caseQuery:"",file.version);
  const outdated=data && data[0]?.version!==file.version;
  const edits = data && !outdated ? recentChanges(data.slice(0,1),Infinity) : [];
  const dated = previous && positions[previous.id] ? datedChanges(
    financialPosition(previous.records,positions[previous.id],previous.confirmed_empty_groups).groups,groups) : [];
  const byDate = dated.length>0 && (mode==="date" || !edits.length);
  const rows = byDate ? dated : edits;
  const errorText = error ? "Could not load version changes." : outdated ? "Newer version available. Reload to see changes." : "";
  if (!rows.length && !errorText) return null;
  const versionLabel = "Previous version · v"+(file.version-1)+" → v"+file.version;
  const dateLabel = previous && "Previous Actual · "+shortDate(previous.as_of);
  return <section className="panel actual-recent">
    <header><h2>Recent changes</h2>
      {edits.length>0 && dated.length>0 ?
        <select aria-label="Compare with" value={mode} onChange={e=>{setMode(e.target.value);setAll(false);}}>
          <option value="version">{versionLabel}</option><option value="date">{dateLabel}</option>
        </select> : rows.length>0 && <span>{byDate?dateLabel:versionLabel}</span>}
      <button className="link" onClick={showHistory}>Version history</button>
    </header>
    {errorText && <p role="alert">{errorText}</p>}
    {!!rows.length && <>
      <div className="change-columns"><span>Item</span><span>Previous</span><span>Current</span><span>Source</span></div>
      {(all?rows:rows.slice(0,3)).map(row=>{
        const record=file.records.find(r=>r.id===row.recordId);
        const format = value=>byDate?money(value):changeValue(value,row.key);
        return <button className="change-columns" key={row.key}
          onClick={()=>byDate?openGroup(row.key):record?setEdit(record):showHistory()}>
          <span>{row.label}</span><span>{format(row.before)}</span><b>{format(row.current)}</b>
          <span>{byDate?previous.name:row.source || "Actual v"+row.version}</span>
        </button>;
      })}
      {rows.length>3 && <button className="link" onClick={()=>setAll(!all)}>{all?"Show fewer":"View all "+rows.length+" changes"}</button>}
    </>}
  </section>;
}

export function ActualReview(props) {
  const {client,file,groups,totals,setEdit}=props;
  const {previous,meeting}=reviewSources(client,file);
  const url=meeting ? "/clients/"+encodeURIComponent(client.id)+"/meetings/"+encodeURIComponent(meeting.id)
    +"/analysis?actual_id="+encodeURIComponent(file.id) : "";
  const {data,error}=useVersionData(url,client.revision);
  const items=reviewItems(groups,totals?.record_amounts||{},file.as_of);
  if (meeting && data && data.revision===client.revision) {
    for (const change of data.changes) {
      const record=file.records.find(r=>r.id===change.record);
      if (!record || record.as_of>meeting.day || change.current==null || Number(change.current)===Number(change.proposed)) continue;
      items.push({record,label:change.label,action:"Actual "+money(change.current)+" · Meeting "+money(change.proposed)+
        " ("+meeting.title+", "+shortDate(meeting.day)+", turn "+change.turn+")"});
    }
  }
  return <>
    {(items.length>0 || error) && <section className="panel actual-review">
      <h2>Information to review</h2>
      {error && <p role="alert">Could not check balances against the latest transcript.</p>}
      {items.map(({record,label,action})=>
        <button key={record.id+action} onClick={()=>setEdit(record)}>
          <strong>{label}</strong><span>{action}</span><Icon name="edit" size={14}/>
        </button>)}
    </section>}
    <Changes {...props} previous={previous}/>
  </>;
}

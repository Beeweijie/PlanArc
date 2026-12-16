import React, { useState } from "react";
import { Empty, Icon } from "../../shared/ui";
import { shortDate } from "../../shared/format";
import { MeetingEditor } from "./MeetingEditor";
import { usePagedResults } from "../../shared/usePagedResults";
import "./meetings.css";

function MeetingLinks({recording,turns,plans,open}) {
  const links = [
    ["recording","mic",recording?"Recording":"Add audio"],
    ["transcript","notes",turns?turns+" turn"+(turns===1?"":"s"):"Transcript"],
    ["analysis","list","Analysis"],
    ["plans","growth","Plans ("+(plans||0)+")"],
  ];
  return <div className="log-links">
    {links.map(([key,icon,name])=>
      <button key={key} className="link" onClick={()=>open(key)}>
        <Icon name={icon} size={14}/>{name}
      </button>)}
  </div>;
}

export function ClientMeetingLog({client,history,go,add,scoped}) {
  const [search,setSearch] = useState("");
  const title = scoped ? "Case meetings" : "Client meetings";
  const owners = new Map(client.cases.flatMap(c=>c.meeting_ids.map(id=>[id,c])));
  const query = search.trim().toLowerCase();
  const rows = history.filter(m=>[m.title, ...(!scoped ? [owners.get(m.id)?.title || "Unassigned"] : [])]
    .some(text=>text.toLowerCase().includes(query)));
  return <div className="client-meeting-log">
    <div className="page-heading">
      <h1>{title}</h1>
      {add}
    </div>
    <section className="panel meeting-log" aria-label={title}>
      <div className="panel-head">
        <h2>Meeting history <span className="count">{rows.length}</span></h2>
        {history.length>0 && <label className="searchbox">
          <Icon name="search" size={16}/>
          <input type="search" aria-label="Search meetings" placeholder={scoped?"Meeting title":"Meeting title or case"}
            value={search} onChange={e=>setSearch(e.target.value)}/>
        </label>}
      </div>
      {!history.length ? <Empty title="No meetings yet">
        Add a meeting to record a conversation or import notes for {client.name}.
      </Empty> : !rows.length ? <Empty title="No matching meetings">
        <button className="link" onClick={()=>setSearch("")}>Clear search</button>
      </Empty> : <table>
        <thead><tr>
          <th scope="col">Date</th><th scope="col">Meeting</th>
          {!scoped && <th scope="col">Case</th>}
          <th scope="col">Open section</th>
        </tr></thead>
        <tbody>{rows.map(m=>{
          const owner=owners.get(m.id);
          const plans=client.plans.filter(f=>f.kind==="Plan" && f.meeting_id===m.id && (!owner || owner.file_ids.includes(f.id)));
          const open=section=>go("meetings",client.id,m.id,section);
          return <tr key={m.id}>
            <td>{shortDate(m.day)}</td>
            <td><button className="directory-name" onClick={()=>open()}>{m.title}</button></td>
            {!scoped && <td>{owner ?
              <button className="link" onClick={()=>go("overview",client.id,"","",owner.id)}>{owner.title}</button> :
              <span className="unassigned-meeting">Unassigned</span>}</td>}
            <td><MeetingLinks recording={m.audio_id} turns={m.transcript.length} plans={plans.length} open={open}/></td>
          </tr>;
        })}</tbody>
      </table>}
    </section>
  </div>;
}

export function MeetingLog({ view, setView, go, addMeeting }) {
  const [adding, setAdding] = useState(false);
  const size = 25;
  const {data, error, retry} = usePagedResults("/meetings?" + new URLSearchParams({...view, size}));
  return <>
    <div className="page-heading">
      <div><h1>Meetings</h1><p>Conversations, notes and plans across all clients.</p></div>
      <button className="btn primary" onClick={()=>setAdding(true)}><Icon name="plus" />Add meeting</button>
    </div>
    <section className="panel meeting-log" aria-label="All client meetings">
      <div className="panel-head"><h2>Meeting history</h2>
        <label className="searchbox"><Icon name="search" size={16} />
          <input type="search" aria-label="Search meetings by title or client" placeholder="Title or client"
            value={view.q} onChange={e=>setView({q:e.target.value,page:1})} />
        </label>
      </div>
      {error ? <p role="alert" className="directory-status">{error} <button className="link" onClick={retry}>Retry</button></p>
        : !data ? <p role="status" className="directory-status">Loading meetings…</p>
        : !data.total ? <Empty title={view.q ? "No matching meetings" : "No meetings yet"}>
          {view.q ? "Try a different title or client name." : "Add a meeting to record a client conversation."}</Empty>
        : <>
          <div className="table-scroll"><table>
            <thead><tr><th scope="col">Date</th><th scope="col">Meeting</th><th scope="col">Client</th><th scope="col">Open section</th></tr></thead>
            <tbody>{data.items.map(m=><tr key={JSON.stringify([m.client_id,m.id])}>
              <td>{shortDate(m.day)}</td>
              <td><button className="directory-name" onClick={()=>go("meetings",m.client_id,m.id)}>{m.title}</button></td>
              <td><button className="link" title="Open client overview" onClick={()=>go("overview",m.client_id)}>
                {m.client_name}<Icon name="chevron" size={13}/></button>
                {(m.phone || m.email) && <small>{m.phone || m.email}</small>}</td>
              <td><MeetingLinks recording={m.recording} turns={m.turns} plans={m.plans}
                open={section=>go("meetings",m.client_id,m.id,section)}/></td>
            </tr>)}</tbody>
          </table></div>
          <div className="directory-paging">
            <span>{(data.page-1)*size+1}–{Math.min(data.page*size,data.total)} of {data.total} {data.total===1 ? "meeting" : "meetings"}</span>
            {data.total>size && <>
              <button className="btn" disabled={data.page===1} onClick={()=>setView({...view,page:data.page-1})}>Previous</button>
              <button className="btn" disabled={data.page*size>=data.total} onClick={()=>setView({...view,page:data.page+1})}>Next</button>
            </>}
          </div>
        </>}
    </section>
    {adding && <MeetingEditor save={addMeeting} close={()=>setAdding(false)} />}
  </>;
}

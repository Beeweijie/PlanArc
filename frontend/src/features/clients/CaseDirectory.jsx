import React, {useState} from "react";
import {Empty, Icon} from "../../shared/ui";
import {shortDate} from "../../shared/format";
import {ActualMenu} from "../files/ActualMenu";
import {CompareDialog, NewFile, fileWorth} from "../files/FileLibrary";
import {FinancialTimeline} from "../files/FinancialTimeline";
import {VersionHistory} from "../files/VersionReview";
import {previousPair, sortedFiles} from "../files/fileSelection";
import {MeetingEditor} from "../meetings/MeetingEditor";
import {CaseDialog, CaseTimestamp} from "./AdviceCases";
import {caseClient, caseGroups, caseItems, caseStatuses, directoryNodes} from "./cases";
import "../files/file-library.css";

const icons={Meeting:"meeting",Recording:"mic",Actual:"wallet",Plan:"growth"};

function DirectoryRow({row,owner,client,positions,byId,open,show,compare,drag,selected,toggle}) {
  const {item,file,depth}=row;
  const parent=byId.get(file?.copied_from);
  const isPlan=item.type==="Plan";
  const source=isPlan && file.copied_from && (parent ?
    (depth && file.copied_version ? "From" : "From "+parent.name)+(file.copied_version?" v"+file.copied_version:"") :
    "Source unavailable");
  const newer=parent && file.copied_version && parent.version>file.copied_version;
  const actions=[];
  if (file) {
    if (!isPlan) actions.push(["Create plan from Actual",()=>show("plan",owner,item)]);
    actions.push([isPlan?"Create variation":"Copy Actual",()=>show(isPlan?"plan":"copy",owner,item)],
      ["Version history",()=>show("history",owner,item)]);
    if (compare) actions.push(["Compare files",()=>compare(file)]);
  }
  if (owner) {
    if (item.type==="Actual") actions.push(["Share with another case",()=>show("assign",owner,item)]);
    actions.push(["Move to case",()=>show("move",owner,item)],["Remove from case",()=>show("remove",owner,item)]);
  }
  const info=[isPlan && parent?.kind === "Plan" ? "Plan variation" : item.type,file && "v"+file.version,
    owner && file && (file.records.length ? file.records.length+(file.records.length===1?" record":" records") : "No records"),
    !owner && shortDate(item.date), owner && source, item.owners.length>1 && "Shared", selected && "Client selected",
    item.note?.transcript?.length && "Transcript"].filter(Boolean);
  return <div className="directory-row" data-depth={depth}
    draggable={!owner && client.cases.length>0}
    onDragStart={e=>{e.dataTransfer.setData("text/plain",item.key);e.dataTransfer.effectAllowed="move";drag(item);}}
    onDragEnd={()=>drag(null)}>
    {!owner && <span className="inbox-grip" aria-hidden="true"/>}
    {toggle}
    <button className="directory-item" onClick={()=>open(item,owner)}>
      <i className={"record-icon "+item.type}><Icon name={icons[item.type]} size={17}/></i>
      <span><b>{item.title}</b><small>{info.join(" · ")}
        {newer && <strong className="file-newer"> · v{parent.version} available</strong>}
      </small>
        {!owner && source && <small>{source}</small>}
        {owner && <small className="compact-date">{shortDate(item.date)}{item.type==="Actual" && " · Net worth "+fileWorth(file,positions[file.id])}</small>}
      </span>
    </button>
    <span className="directory-worth">{item.type==="Actual" && <><small>Net worth</small>{fileWorth(file,positions[file.id])}</>}</span>
    <time dateTime={item.date}>{shortDate(item.date)}</time>
    <div className="directory-actions">
      {!owner ? <button className="link" aria-label={"Add to case · "+item.title} onClick={()=>show("assign",null,item)}>Add to case</button> :
        <button className="btn small-btn" aria-label={"Open "+item.title} onClick={()=>open(item,owner)}>Open</button>}
      {!!actions.length && <ActualMenu floating label={"More options for "+item.title} actions={actions}/>}
    </div>
  </div>;
}

function TreeToggle({name, expanded, toggle, searching}) {
  return <button className="directory-toggle" aria-expanded={expanded} disabled={searching}
    aria-label={(expanded ? "Collapse " : "Expand ") + name} onClick={toggle}>
    <Icon name={expanded ? "down" : "chevron"} size={15}/>
  </button>;
}

function DirectoryNode({node, context}) {
  const {row, children} = node;
  const {selected, searching} = context;
  const [collapsed, setCollapsed] = useState(false);
  const expanded = searching || !collapsed;
  const toggle = children.length > 0 && <TreeToggle name={row.item.title}
    {...{expanded, searching}} toggle={() => setCollapsed(!collapsed)}/>;
  return <li className="directory-node">
    <DirectoryRow {...context} row={row} toggle={toggle}
      selected={row.file && selected?.id===row.file.id && selected.version===row.file.version}/>
    {expanded && children.length > 0 && <ul>
      {children.map(child => <DirectoryNode key={child.key} node={child} context={context}/>)}
    </ul>}
  </li>;
}

function DirectorySection({label, entries, active, context}) {
  const [collapsed, setCollapsed] = useState(false);
  const expanded = !!active || context.searching || !collapsed;
  const nodes = directoryNodes(entries);
  return <div className="directory-section">
    {!active && <h3>
      <button aria-expanded={expanded} disabled={context.searching} onClick={() => setCollapsed(!collapsed)}>
        <Icon name={expanded ? "down" : "chevron"} size={15}/>{label} <span>{entries.length}</span>
      </button>
    </h3>}
    {expanded && <ul aria-label={label}>
      {nodes.map(node => <DirectoryNode key={node.key} {...{node, context}}/>)}
    </ul>}
  </div>;
}

function Unassigned({group, client, show, searching, ...props}) {
  const rows = group?.rows || [];
  const files = group?.files || [];
  const add = ["Meeting", "Recording", "Actual", "Plan"].map(label => [label, () => show(label.toLowerCase())]);
  const compare = files.length >= 2 ? file => show("compare", null, null, {files,file}) : null;
  const selected = client.choices.filter(c => files.some(f => f.id === c.plan.id)).at(-1)?.plan;
  return <section className="panel directory-branch inbox" aria-label="Unassigned">
    <header>
      <h2>Unassigned <span className="count">{rows.length}</span></h2>
      <div className="directory-actions">
        <ActualMenu label="Add to Unassigned" trigger={<><Icon name="plus" size={15}/>Add</>} actions={add}/>
      </div>
    </header>
    {rows.length ? <>
      <p className="inbox-hint">{client.cases.length ? "Drag an item onto a case or choose Add to case." : "Choose Add to case to create a case for an item."}</p>
      <ul aria-label="Unassigned items">
        {rows.map(row => <li key={row.item.key}>
          <DirectoryRow {...{row,client,show,compare,...props}} owner={null}
            selected={row.file && selected?.id===row.file.id && selected.version===row.file.version}/>
        </li>)}
      </ul>
    </> : <p className="case-empty">{searching ? "No matching items." : "No unassigned meetings or files."}</p>}
  </section>;
}

function CaseDetails({owner, client, files}) {
  const actuals = files.filter(f => f.kind === "Actual").length;
  const followUps = (owner.next_steps || []).filter(step => !step.done).length +
    client.meetings.filter(m => owner.meeting_ids.includes(m.id) && m.follow_up?.trim() &&
      !owner.completed_follow_ups?.includes(m.id)).length;
  const hasRecords = owner.meeting_ids.length || files.length || followUps;
  return <div className="directory-summary">
    {owner.objective && <p title={owner.objective}>{owner.objective}</p>}
    <dl className="case-facts">
      <dt>Created</dt><dd><CaseTimestamp value={owner.created_at}/></dd>
      <dt>Last updated</dt><dd><CaseTimestamp value={owner.updated_at}/></dd>
      <dt>Adviser</dt><dd>{owner.adviser || client.assigned_adviser || "Unassigned"}</dd>
    </dl>
    {hasRecords ? <dl className="case-totals">
      <dt>Meetings</dt><dd>{owner.meeting_ids.length}</dd>
      <dt>Actuals</dt><dd>{actuals}</dd>
      <dt>Plans</dt><dd>{files.length - actuals}</dd>
      <dt>Open follow-ups</dt><dd className={followUps ? "has-follow-ups" : undefined}>{followUps}</dd>
    </dl> : <span className="case-no-records">No records yet</span>}
  </div>;
}

function Branch({group,active,searching,dragged,drag,openCase,show,client,...props}) {
  const {owner,title,rows,files}=group;
  const [collapsed,collapse]=useState(false);
  const [over,setOver]=useState(false);
  const expanded=!!active || searching || !collapsed;
  const sections = [
    ["Meetings", rows.filter(row => row.item.note)],
    ["Financial files", rows.filter(row => row.file)],
  ].filter(([, entries]) => entries.length);
  const compare=files.length>=2 ? file=>show("compare",owner,null,{files,file}) : null;
  const selected=client.choices.filter(c=>files.some(f=>f.id===c.plan.id)).at(-1)?.plan;
  const context = {owner,client,show,compare,drag,selected,searching,...props};
  const add=[
    ...(!active ? [["Meeting",()=>show("meeting",owner)],["Recording",()=>show("recording",owner)]] : []),
    ["Actual",()=>show("actual",owner)],["Plan",()=>show("plan",owner)],
    ["Add existing",()=>show("add",owner)],
  ];
  return <section aria-label={title} className={"panel directory-branch"+(over?" receiving":"")}
    onDragOver={e=>{if(owner && dragged){e.preventDefault();e.dataTransfer.dropEffect="move";setOver(true);}}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOver(false);}}
    onDrop={e=>{
      if(!owner || !dragged)return;
      e.preventDefault();setOver(false);drag(null);collapse(false);
      show("assign",null,dragged,{destination:owner.id});
    }}>
    <header>
      {!active && !rows.length && <span className="empty-branch-icon"><Icon name="briefcase" size={16}/></span>}
      {!active && !!rows.length && <button className="directory-toggle" aria-expanded={expanded} disabled={searching}
        aria-label={(expanded?"Collapse ":"Expand ")+title} onClick={()=>collapse(!collapsed)}>
        <Icon name={expanded?"down":"chevron"} size={16}/>
      </button>}
      <h2>{active ? <>Financial files <span className="count">{rows.length}</span></> :
        <button onClick={()=>openCase(owner.id)}>{title}</button>}</h2>
      <div className="directory-actions">
        {compare && owner && <button className="link branch-compare" onClick={()=>compare()}>Choose files to compare</button>}
        <ActualMenu floating label={"Add to "+title} trigger={<><Icon name="plus" size={15}/>Add</>} actions={add}/>
      </div>
      {!active && <span className="case-status" data-status={owner.status}>{owner.status}</span>}
      {!active && <CaseDetails {...{owner, client, files}}/>}
    </header>
    {expanded && (!!rows.length || active) && (rows.length ? <div className={active ? "directory-files" : "directory-tree"}>
      {sections.map(([label, entries]) => <DirectorySection key={label} {...{label,entries,active,context}}/>)}
    </div> : <div className="case-empty">
      <p>No financial files in this case yet.</p>
      {active && <div className="actions">
        <button className="btn primary" onClick={()=>show("actual",owner)}>Add Actual</button>
        <button className="link" onClick={()=>show("add",owner)}>Add existing</button>
      </div>}
    </div>)}
  </section>;
}

export default function CaseDirectory({client,activeCase,saveCase,openCase,addMeeting,createFile,go,positions,actuals,originMeeting}) {
  const [query,setQuery]=useState("");
  const [status,setStatus]=useState("All");
  const [tree,setTree]=useState(true);
  const [timeline,setTimeline]=useState(false);
  const [dialog,setDialog]=useState(null);
  const [dragged,drag]=useState(null);
  const scoped=caseClient(client,activeCase);
  const items=caseItems(client);
  const fileItems=new Map(items.filter(i=>!i.note).map(i=>[i.id,i]));
  const byId=new Map(client.plans.map(f=>[f.id,f]));
  const matches=caseGroups(client,items,activeCase,query,tree);
  const groups=matches.filter(g => g.owner && (activeCase || status === "All" || g.owner.status === status));
  const inbox=matches.find(g=>!g.owner);
  const searching=!!query.trim();
  const show=(mode,owner=null,item=null,extra={})=>{
    const parents = fileItems.get(item?.copied_from)?.owners;
    const destination = !owner && item?.type === "Plan" && parents?.length === 1 ? parents[0].id : undefined;
    setDialog({mode,owner,item,destination,...extra});
  };
  const close=()=>setDialog(null);
  const open=(item,owner)=>go(item.note?"meetings":"file",client.id,item.id,"",owner?.id || "");
  const {mode,owner,item}=dialog || {};
  const files=sortedFiles(client.plans.filter(f=>owner ? owner.file_ids.includes(f.id) :
    !client.cases.some(c=>c.file_ids.includes(f.id))));
  const source=item?.field==="file_ids" && byId.get(item.id);
  const title=activeCase?"Financial files":"Cases";
  return <>
    <div className="financial-library">
      {!activeCase && <div className="page-heading library-heading">
        <h1>Cases</h1>
        <button className="btn primary" onClick={()=>show("create")}><Icon name="plus" size={16}/>New case</button>
      </div>}
      <div className="case-directory-tools">
        {!timeline && <>
          <label className="searchbox"><Icon name="search" size={16}/>
            <input type="search" aria-label={"Search "+title.toLowerCase()}
              placeholder={activeCase?"Find a file":"Find a case, meeting or file"} value={query} onChange={e=>setQuery(e.target.value)}/>
          </label>
          {!activeCase && <div className="file-views" role="group" aria-label="Case status">
            {["All", ...caseStatuses].map(value =>
              <button key={value} aria-pressed={status===value} onClick={()=>setStatus(value)}>{value}</button>)}
          </div>}
          {activeCase && <div className="file-views" role="group" aria-label="File layout">
            <button aria-pressed={tree} onClick={()=>setTree(true)}>Tree</button>
            <button aria-pressed={!tree} onClick={()=>setTree(false)}>List</button>
          </div>}
        </>}
        <button className="btn" onClick={()=>setTimeline(!timeline)}>{timeline?"Back to "+title.toLowerCase():"Balances over time"}</button>
        {!activeCase && scoped.plans.length>1 && <button className="btn" onClick={()=>show("compare",null,null,{files:scoped.plans})}>
          <Icon name="compare" size={15}/>Compare files
        </button>}
      </div>
      <div hidden={timeline}>
        <div className={activeCase ? "" : "directory-board"}>
          <div className={activeCase ? "" : "directory-cases"} key={status + ":" + (client.cases[0]?.id || "")}>
            {groups.map(group=><Branch key={group.owner.id} active={activeCase}
              {...{searching,group,client,dragged,drag,openCase,open,show,positions,byId}}/>)}
            {!groups.length && (client.cases.length || searching || activeCase ?
              <Empty title="No matches"><button className="link" onClick={()=>{setQuery("");setStatus("All");}}>Clear filters</button></Empty> :
              <Empty title="No cases yet"><button className="link" onClick={()=>show("create")}>Create first case</button></Empty>)}
          </div>
          {!activeCase && <Unassigned group={inbox} {...{searching,client,drag,open,show,positions,byId}}/>}
        </div>
      </div>
      {timeline && <FinancialTimeline client={scoped} actuals={actuals} positions={positions} openFile={id=>go("file",client.id,id)}/>}
    </div>
    {dialog && (mode==="compare" ?
      <CompareDialog files={dialog.files} current={dialog.file} close={close}
        initialPair={!dialog.file && previousPair(client.id, owner?.id, dialog.files)}
        compare={(a,b)=>go("compare",client.id,a,b,owner?.id || "")}/> :
      mode==="history" ? <VersionHistory client={caseClient(client,owner)} file={source}
        caseQuery={owner?"?case_id="+encodeURIComponent(owner.id):""} close={close}/> :
      mode==="meeting" ? <MeetingEditor client={client} save={(id,note)=>addMeeting(id,note,{caseId:owner?.id || ""})} close={close}/> :
      ["plan","actual","copy"].includes(mode) ?
        <NewFile files={files} kind={mode==="copy"?undefined:mode==="plan"?"Plan":"Actual"}
          meeting={mode==="plan" && source?.kind!=="Plan" ? originMeeting : undefined}
          initialSource={source || (mode==="plan" ? files.find(f=>f.kind==="Actual") : undefined)}
          fixedSource={source?.kind==="Plan"} create={data=>createFile(data,owner?.id || "")} close={close}/> :
        <CaseDialog active={owner} cases={client.cases} clientId={client.id} {...{dialog,items,saveCase,addMeeting,close,openCase}}/>)}
  </>;
}

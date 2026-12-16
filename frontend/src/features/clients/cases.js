import {fileTree, libraryFiles} from "../files/fileSelection.js";

export const caseStatuses = ["In progress", "Awaiting decision", "Completed"];

export function nextCaseStep({status, hasMeeting, actual, plans, compared, decided, remaining}) {
  if (status === "Completed") return ["Case completed", "Review decisions", "decisions"];
  if (decided) return remaining
    ? ["Decision recorded", "Review follow-ups", "decisions"]
    : ["Decision recorded", "Review case completion", "decisions"];
  if (!actual && !plans) return hasMeeting
    ? ["Establish the client’s current position", "Add Actual", "actual"]
    : ["Start with the client’s objectives", "New meeting", "meeting"];
  if (!plans) return actual.records.length
    ? ["Build a plan from the selected Actual", "Create plan", "plan"]
    : ["Record the client’s current position", "Add financial records", "records"];
  if (!actual && plans === 1) return ["Choose a baseline for comparison", "Add Actual", "actual"];
  if (compared || status === "Awaiting decision")
    return ["Review the options with the client", "Review comparison", "compare"];
  return ["Compare the saved options", "Compare files", "compare"];
}

export function overviewActivity(client, today) {
  const cases = client.cases || [];
  const completed = new Set(cases.flatMap(c => c.completed_follow_ups || []));
  const meetings = [...client.meetings].sort((a, b) => b.day.localeCompare(a.day));
  return {
    last: meetings.find(m => m.day <= today),
    followUps: meetings.filter(m => m.follow_up?.trim() && !completed.has(m.id)),
    open: cases.filter(c => c.status !== "Completed"),
    awaiting: cases.filter(c => c.status === "Awaiting decision"),
    unassignedDecisions: client.choices.filter(choice => !cases.some(c => c.file_ids.includes(choice.plan.id))),
  };
}

export function caseClient(client, active) {
  if (!active) return client;
  const files = new Set(active.file_ids);
  const meetings = new Set(active.meeting_ids);
  return {
    ...client,
    plans: client.plans.filter(file => files.has(file.id)),
    meetings: client.meetings.filter(note => meetings.has(note.id)),
    choices: client.choices.filter(choice => files.has(choice.plan.id)),
  };
}

// Recordings, transcripts and notes move together as one meeting.
export function caseItems(client) {
  const cases = client.cases || [];
  return [
    ...client.meetings.map(m => ({
      key: "meeting:" + m.id, id: m.id, field: "meeting_ids", note: m,
      type: m.audio_id ? "Recording" : "Meeting", title: m.title, date: m.day, filename: m.filename,
      owners: cases.filter(c => c.meeting_ids.includes(m.id)),
    })),
    ...client.plans.map(f => ({
      key: "file:" + f.id, id: f.id, field: "file_ids", type: f.kind, title: f.name, date: f.as_of, version: f.version, copied_from: f.copied_from,
      owners: cases.filter(c => c.file_ids.includes(f.id)),
    })),
  ].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}

// Traverse only this branch. A shared Actual can have a separate tree in each case.
export function dependentPlans(items, source, owner) {
  if (!source || source.note) return [];
  const children = new Map();
  for (const item of items) {
    if (item.type !== "Plan" || !item.copied_from) continue;
    if (owner ? !item.owners.some(c => c.id === owner.id) : item.owners.length) continue;
    if (!children.has(item.copied_from)) children.set(item.copied_from, []);
    children.get(item.copied_from).push(item);
  }
  const result = [];
  const ids = new Set([source.id]);
  for (const id of ids) {
    for (const child of children.get(id) || []) {
      if (ids.has(child.id)) continue;
      ids.add(child.id);
      result.push(child);
    }
  }
  return result;
}

export function itemIds(items) {
  return {
    file_ids: items.filter(i => i.field === "file_ids").map(i => i.id),
    meeting_ids: items.filter(i => i.field === "meeting_ids").map(i => i.id),
  };
}

// Make each branch independently collapsible without changing search results.
export function directoryNodes(rows) {
  const roots = [], path = [];
  for (const row of rows) {
    const node = {key:row.item.key, row, children:[]};
    path.length = row.depth;
    (path.at(-1)?.children || roots).push(node);
    path.push(node);
  }
  return roots;
}

// Only a source present in this group can be a parent. A shared Actual can
// head a different branch in each case without moving or copying its plans.
export function caseGroups(client, items, active, query="", tree=true) {
  const text=query.trim().toLowerCase();
  const matches=value=>value?.toLowerCase().includes(text);
  const groups=active ? [active] : [...client.cases,null];
  const byFile=new Map(items.filter(i=>!i.note).map(i=>[i.id,i]));
  return groups.flatMap(owner=>{
    const title=owner?.title || "Unassigned";
    const belongs=item=>owner ? item.owners.some(c=>c.id===owner.id) : !item.owners.length;
    const meetings=active ? [] : items.filter(i=>i.note && belongs(i));
    const files=client.plans.filter(file=>belongs(byFile.get(file.id)));
    const {snapshots,plans,ordered}=libraryFiles(files);
    const financial=owner && tree ? fileTree([...snapshots,...plans]) : ordered.map(file=>({file,depth:0}));
    const rows=[
      ...meetings.map(item=>({item,depth:0})),
      ...financial.map(({file,depth})=>({file,depth,item:byFile.get(file.id)})),
    ];
    if (!owner) rows.sort((a,b) => (b.item.date || "").localeCompare(a.item.date || ""));
    if (!text || matches(title) || matches(owner?.objective)) return [{owner,title,rows,files}];
    const visible=new Set(), path=[];
    for (const row of rows) {
      path.length=row.depth;
      path.push(row);
      if ([row.item.title,row.item.type,row.item.filename].some(matches))
        for (const ancestor of path) visible.add(ancestor);
    }
    return visible.size ? [{owner,title,files,rows:rows.filter(row=>visible.has(row))}] : [];
  });
}

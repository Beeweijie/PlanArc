// Version keys use JSON Pointer escaping. Match stable IDs, never display names.
const decode = s => s.replaceAll("~1", "/").replaceAll("~0", "~");

export function recentChanges(versions, limit = 3) {
  const rows = [];
  for (const {version, changes} of versions) {
    const fields = new Map(changes.map(c => [c.key, c.current]));
    for (const change of changes) {
      const [collection, id, field] = change.key.split("/");
      const record = collection === "records" && id;
      const prefix = "records/" + id + "/";
      // A meeting balance update also writes its source. Show them together.
      if (record && field === "source" && fields.has(prefix+"amount")) continue;
      const source = record && field === "amount" ? fields.get(prefix+"source") : null;
      rows.push({
        ...change, version,
        recordId: record ? decode(id) : null,
        source: typeof source==="string" ? source : "",
        label: record ? change.label.replace(/^Records · /,"").replace(/ · Amount$/, "") : change.label,
      });
      if (rows.length >= limit) return rows;
    }
  }
  return rows;
}

export function reviewItems(groups, amounts, asOf) {
  const pending = [], rates = [], stale = [];
  for (const group of groups) {
    for (const record of group.members) {
      const item = {record, label:record.name};
      if (group.missing && amounts[record.id] == null)
        pending.push({...item, action:"Check amount"});
      else if (record.rate == null && (
        (record.kind==="Cash" && ["Savings account", "Term deposit"].includes(record.subtype)) ||
        (record.kind==="Loan" && ["Principal and interest", "Interest only"].includes(record.subtype))
      )) rates.push({...item, action:"Check interest rate"});
      else if (record.kind==="Super" && record.as_of && asOf &&
        record.as_of < (Number(asOf.slice(0,4))-1)+asOf.slice(4))
        stale.push({...item, action:"Balance over 12 months old"});
    }
  }
  return [...pending, ...rates, ...stale];
}

// A file can also be opened from the client library, outside a Case route.
export function reviewSources(client, file) {
  const owner = client.cases.find(c=>c.file_ids.includes(file.id));
  const inScope = (id,field) => owner ? owner[field].includes(id) :
    !client.cases.some(c=>c[field].includes(id));
  const previous = [...client.plans].reverse()
    .filter(p=>p.kind==="Actual" && p.as_of && p.as_of<file.as_of && inScope(p.id,"file_ids"))
    .sort((a,b)=>b.as_of.localeCompare(a.as_of))[0];
  const meeting = client.meetings.filter(m=>m.day>=file.as_of && inScope(m.id,"meeting_ids") &&
    m.transcript.some(turn=>turn.role==="Client"))
    .sort((a,b)=>b.day.localeCompare(a.day))[0];
  return {previous,meeting};
}

// Different snapshots can use unrelated account IDs. Compare like-for-like AUD totals.
export function datedChanges(previous, current) {
  return current.flatMap(group=>{
    const before = previous.find(g=>g.key===group.key)?.value;
    if (before==null || group.value==null || Math.round(before*100)===Math.round(group.value*100)) return [];
    return [{key:group.key, label:group.label+(group.monthly?" / month":""), before, current:group.value}];
  });
}

import React, {useState} from "react";
import { Field } from "../../shared/ui";

export function CaseDestination({cases, value, change}) {
  if (!cases?.length) return null;
  return <Field label="Destination case" span>
    <select value={value || ""} onChange={e => change(e.target.value)}>
      <option value="">Unassigned</option>
      {cases.map(c => <option key={c.id} value={c.id}>{c.title} · {c.status}</option>)}
    </select>
  </Field>;
}

// A known case context takes precedence. Outside a case, use the source's
// membership and require a choice only when the Actual is shared.
export function usePlanDestination(cases, sourceId) {
  const [choice, setChoice] = useState(null);
  const owners = sourceId ? cases?.filter(c => c.file_ids.includes(sourceId)) || [] : [];
  const selected = choice?.source === sourceId && owners.find(c => c.id === choice.id);
  const id = owners.length === 1 ? owners[0].id : selected?.id;
  const required = owners.length > 1 && !id;
  const field = owners.length > 0 && <Field label="Destination case" span>
    <select value={id || ""} required disabled={owners.length === 1}
      onChange={e => setChoice({source:sourceId, id:e.target.value})}>
      {owners.length > 1 && <option value="">Choose a case…</option>}
      {owners.map(c => <option key={c.id} value={c.id}>{c.title} · {c.status}</option>)}
    </select>
  </Field>;
  return {id, field, required};
}

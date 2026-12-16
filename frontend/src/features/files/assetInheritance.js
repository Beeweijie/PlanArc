import { isAsset, isInvestmentAccount, recordSections } from "./recordFields.js";

const empty = value => value == null || value === "";
function fieldValue(row, key) {
  if (key === "valuation_method" && isInvestmentAccount(row)) {
    return row.details?.valuation_method || "Statement total";
  }
  return key.startsWith("record.") ? row[key.slice(7)] : row.details?.[key];
}

function differs(spec, a, b) {
  if (spec.type === "list" || spec.type === "dates") {
    const left = a || [], right = b || [];
    return left.length !== right.length || left.some((row, i) => spec.type === "dates"
      ? row !== right[i]
      : spec.columns.some(column => differs(column, row[column.key], right[i][column.key])));
  }
  if (empty(a) || empty(b)) return empty(a) !== empty(b);
  return spec.type === "number" ? Number(a) !== Number(b) : String(a) !== String(b);
}

export function assetChanges(before, current) {
  return recordSections(current, "Plan", true).flatMap(group => group.fields).filter(spec => {
    if (spec.key === "assumption_source" || spec.readOnly) return false;
    return differs(spec, fieldValue(before, spec.key), fieldValue(current, spec.key));
  });
}

export function assetAmount(value, currency, signed = false) {
  if (empty(value)) return "Pending";
  return new Intl.NumberFormat("en-AU", {
    style: "currency", currency: currency || "AUD", maximumFractionDigits: 2,
    signDisplay: signed ? "exceptZero" : "auto",
  }).format(value);
}

export function assetDifference(source, row) {
  const currency = row.details?.currency || "AUD";
  if (!source || (source.details?.currency || "AUD") !== currency ||
      empty(source.amount) || empty(row.amount)) return "—";
  return assetAmount(Number(row.amount) - Number(source.amount), currency, true);
}

// Compare displays the client's AUD share. Show changes in the original currency.
export function bankTerms(source, row) {
  if (!source || row.kind !== "Cash") return [];
  const terms = [
    ["Rate", r => r.rate, (_, v) => Number(v) + "%"],
    ["Available", r => r.details?.available_balance, (r, v) => assetAmount(v, r.details?.currency)],
    ["Set aside", r => r.reserved, (r, v) => assetAmount(v, r.details?.currency)],
  ];
  return terms.flatMap(([label, value, format]) => {
    const show = r => empty(value(r)) ? "—" : format(r, value(r));
    const before = show(source);
    const after = show(row);
    return before === after ? [] : [label + " " + before + " → " + after];
  });
}

// The lineage endpoint returns only differences. Rebuild from the saved file,
// never from a Compare draft, which may contain additional unsaved changes.
export function archivedAssetSource(saved, lineage) {
  const parent = lineage?.source;
  if (!parent || parent.id !== saved.copied_from || parent.version !== saved.copied_version) return null;
  const records = new Map(saved.records.filter(isAsset).map(r => [r.id, structuredClone(r)]));
  const events = new Map(saved.events?.map(event => [event.id, event]));
  for (const {key, before} of lineage.overrides) {
    const [group, id, field, detail] = key.split("/").map(s => s.replaceAll("~1", "/").replaceAll("~0", "~"));
    if (group === "events" && !field) {
      if (before) events.set(id, before);
      else events.delete(id);
    }
    if (group !== "records" || !records.has(id)) continue;
    const r = records.get(id);
    if (!field) records.delete(id); // Created locally after the copy.
    else if (field === "details" && detail) r.details[detail] = before;
    else r[field] = before;
  }
  return {...parent, records: [...records.values()], events: [...events.values()]};
}

export function assetInheritance(file, parent, loading = false) {
  const result = new Map();
  if (file?.kind !== "Plan" || !file.copied_from) return result;
  const verified = file.copied_version && parent && file.copied_from === parent.id && file.copied_version === parent.version;
  const originals = new Map(verified ? parent.records.map(r => [r.id, r]) : []);
  const originalEvents = new Set(verified ? parent.events?.map(e => e.id) : []);
  for (const row of file.records.filter(isAsset)) {
    const source = originals.get(row.id);
    if (verified && (!source || source.kind !== row.kind || source.subtype !== row.subtype)) continue;
    const posted = verified && file.events?.some(e => e.date === file.as_of && !originalEvents.has(e.id) &&
      (e.source_id === row.id || e.target_id === row.id));
    const changed = source && assetChanges(source, row).length > 0;
    const reason = row.details?.assumption_source;
    result.set(row.id, {
      source, loading, posted, changed,
      origin: verified ? parent.name + " v" + parent.version : "",
      reason: reason && reason !== source?.details?.assumption_source ? reason : "",
      status: loading ? "Checking source…" : !verified ? "Source version unavailable" :
        posted ? "Opening movement" : changed ? "Overridden" : "Inherited",
    });
  }
  return result;
}

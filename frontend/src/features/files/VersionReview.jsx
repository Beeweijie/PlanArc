import React, { useEffect, useState } from "react";
import { api } from "../../shared/api";
import { money, shortDate } from "../../shared/format";
import { Field, Modal } from "../../shared/ui";

export function useVersionData(url, version) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!url) return;
    let active = true;
    api(url).then(data => {
      if (active) setResult({url, version, data});
    }, e => {
      if (active) setResult({url, version, error:e.message});
    });
    return () => {active = false;};
  }, [url, version]);
  return result?.url === url && result.version === version ? result : {};
}

export function filePath(client, file) {
  return "/clients/" + encodeURIComponent(client.id) + "/files/" + encodeURIComponent(file.id);
}

export function display(value, key) {
  if (value == null || value === "") return key.endsWith("/annual_super_draw") ? "As needed" : "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.map(v => display(v, key)).join(" / ") || "None";
  if (typeof value === "object") return Object.entries(value)
    .filter(([k,v]) => k !== "id" && v != null && v !== "" && v !== false && (!Array.isArray(v) || v.length))
    .map(([k,v]) => k.replaceAll("_", " ") + " " + display(v, k)).join(" · ");
  if (/(^|\/)(annual_target|annual_super_draw|annual_amount|amount|mortgage|invest|cash_reserve|at_retirement|terminal_target|one_off)$/.test(key))
    return money(value);
  return String(value);
}

export function Changes({rows}) {
  return <div className="change-list">{rows.map(row => <div key={row.key}>
    <span>{row.label}</span><b>{display(row.before, row.key)} → {display(row.current, row.key)}</b>
  </div>)}</div>;
}

export function VersionHistory({client, file, caseQuery, close}) {
  const {data, error} = useVersionData(filePath(client,file) + "/versions" + caseQuery, file.version);
  return <Modal title="Version history" onClose={close} wide>
    <h3>{file.name}</h3>
    {file.created_at && <p className="form-hint">Created {new Date(file.created_at).toLocaleString("en-AU")}
      {file.generation_method && " · " + file.generation_method}</p>}
    {error ? <p role="alert">{error}</p> : !data ? <p role="status">Loading versions…</p> :
      data.map((item,index) => {
        const source = client.plans.find(f => f.id === item.source_id);
        return <details className="file-history" key={item.version} open={index === 0}>
          <summary>v{item.version} · {item.name}{index === 0 && " · Current"}</summary>
          <p>As at {shortDate(item.as_of)}{source && " · From " + source.name}
            {source && item.source_version && " v" + item.source_version}</p>
          {file.kind === "Plan" && <p>Annual budget {display(item.annual_target,"annual_target")} · Super withdrawal {display(item.annual_super_draw,"/annual_super_draw")}</p>}
          {item.changes.length > 0 && <Changes rows={item.changes}/>}
        </details>;
      })}
  </Modal>;
}

export function UpdateBaseline({client, file, caseQuery, candidates, updateWorkspace, notify, close}) {
  const [sourceId, setSourceId] = useState(candidates[0].id);
  const [picks, setPicks] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endpoint = filePath(client,file) + "/lineage";
  const source = candidates.find(f => f.id === sourceId);
  const {data, error:loadError} = useVersionData(endpoint + "/review" + (caseQuery || "?") +
    (caseQuery ? "&" : "") + "source_id=" + encodeURIComponent(sourceId), file.version);
  const stale = data && (file.version !== data.version || source.version !== data.source_version);
  const take = row => picks[row.key] ?? (!data.unverified && !row.overridden);
  async function apply() {
    if (busy || !data || stale) return;
    setBusy(true);
    setError("");
    try {
      const workspace = await api(endpoint + caseQuery, "POST", {
        version:data.version, source_id:sourceId, source_version:data.source_version,
        accept:data.changes.filter(take).map(row => row.key),
      });
      updateWorkspace(workspace);
      close();
      notify("Baseline updated. Saved as v" + (file.version + 1) + ".");
    } catch (err) {setError(err.message); setBusy(false);}
  }
  return <Modal title="Update baseline" wide onClose={() => !busy && close()}>
    <Field label="New baseline">
      <select value={sourceId} disabled={busy} onChange={e => {setSourceId(e.target.value); setPicks({}); setError("");}}>
        {candidates.map(f => <option value={f.id} key={f.id}>{f.name} · {f.kind} v{f.version} · {shortDate(f.as_of)}</option>)}
      </select>
    </Field>
    <p className="form-hint">Only {file.name} will change. Tick the values to use from the new baseline. Unticked values stay as saved in v{file.version}.</p>
    {data?.unverified && <p className="form-hint">The original version is unavailable. All current values are kept unless you select a replacement.</p>}
    {data && source.as_of !== file.as_of && <p className="form-hint">The balance dates differ. Check dated movements and budget amounts before saving.</p>}
    {stale ? <p role="alert">This file or its source changed. Refresh to review again.</p> :
      data ? data.changes.length ? <div className="baseline-review">
        <div className="baseline-head"><span>Use new value</span><span>Original</span><span>This plan</span><span>New value</span></div>
        {data.changes.map(row => <label key={row.key}>
          <span><input type="checkbox" disabled={busy} checked={take(row)}
            onChange={e => setPicks({...picks,[row.key]:e.target.checked})}/>
            <span>{row.label}{row.overridden && <small>Edited in plan</small>}</span></span>
          <span>{data.unverified ? "Unknown" : display(row.before,row.key)}</span>
          <span>{display(row.current,row.key)}</span><span>{display(row.incoming,row.key)}</span>
        </label>)}
      </div> : <p>No new values to apply. Only the source reference will change.</p>
      : !loadError && <p role="status">Checking changes…</p>}
    {(error || loadError) && <p className="error" role="alert">{error || loadError}</p>}
    <div className="dialog-actions"><button className="btn" disabled={busy} onClick={close}>Cancel</button>
      <button className="btn primary" disabled={busy || !data || stale} onClick={apply}>Save as v{file.version + 1}</button></div>
  </Modal>;
}

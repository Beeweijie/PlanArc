import React, { useState } from "react";
import { caseStatuses } from "./cases";

export function StatusPicker({status, change}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function update(next) {
    setBusy(true);
    setError("");
    try { await change(next); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <>
    <select className="case-status" data-status={status} aria-label="Case status"
      disabled={busy} value={status} onChange={e => update(e.target.value)}>
      {caseStatuses.map(s => <option key={s}>{s}</option>)}
    </select>
    {error && <span className="error" role="alert">{error}</span>}
  </>;
}

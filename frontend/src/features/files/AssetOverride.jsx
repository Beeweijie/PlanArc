import React from "react";
import { Field } from "../../shared/ui";
import { assetDifference, bankTerms } from "./assetInheritance";

export function AssetStatus({ inheritance, record, showReason = false }) {
  if (!inheritance) return null;
  const {source, status, reason, changed, origin} = inheritance;
  const diff = assetDifference(source, record);
  const terms = showReason && changed ? bankTerms(source, record) : [];
  return <>
    <small className="asset-state" title={origin}>{status}
      {changed && diff !== "—" && Number(record.amount) !== Number(source.amount) && " · " + diff}
      {showReason && origin && " · " + origin}
    </small>
    {terms.length > 0 && <small>{terms.join(" · ")}</small>}
    {showReason && reason && <small className="asset-reason" title={reason}>{reason}</small>}
  </>;
}

export function AssetOverride({ inheritance, changes, editing, resetPending,
  busy, reason, onReason, onOverride, onReset }) {
  const { source, origin, loading, posted, status } = inheritance;
  const resetting = resetPending && !editing;
  return <section className="asset-override" aria-label="Plan source">
    <div className="asset-override-head">
      <div>
        <strong>{resetting ? "Reset pending" : editing ? "Override in progress" : status}</strong>
        {origin && <span> · {origin}</span>}
      </div>
      {source && !posted && changes.length > 0 &&
        <button type="button" className="btn small-btn" disabled={busy} onClick={onReset}>Reset to source</button>}
      {!editing && <button type="button" className="btn small-btn" disabled={loading || busy}
        onClick={onOverride}>Override</button>}
    </div>
    {resetting && <p role="status">Save to restore the source values for this record only.</p>}
    {!loading && !source && <p>The source version is unavailable. You can override this record, but cannot reset it.</p>}
    {posted && <p>An opening movement affects this account. Review Cash movements before changing the balance. Reset is unavailable.</p>}
    {editing ? <Field label="Override reason">
      <input type="text" maxLength={4000} required={changes.length > 0} pattern=".*\S.*"
        placeholder="Explain the change to this plan" value={reason}
        onChange={e => onReason(e.target.value)} />
    </Field> : !resetting && reason && <p className="asset-reason"><b>Reason</b> {reason}</p>}
  </section>;
}

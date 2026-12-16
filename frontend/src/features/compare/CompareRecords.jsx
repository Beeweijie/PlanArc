import React from "react";
import { categoryFor, fileCategories, moduleFor, modulesInFile } from "../files/fileModules";
import { comparableAmount, positionAmount } from "../files/financialPosition";
import { Icon } from "../../shared/ui";
import { money } from "../../shared/format";
import { AssetStatus } from "../files/AssetOverride";

export function EditorCategories({ active, select }) {
  return <nav className="cmp-tabs cmp-editor-tabs" aria-label="File editor categories">
    {[...fileCategories.map(c => [c.id,c.tab]),["strategy","File & strategy"]].map(([id,label]) =>
      <button type="button" key={id} aria-pressed={active === id} onClick={() => select(id)}>{label}</button>)}
  </nav>;
}

export function CompareRecords({file, category, canEdit, totals, edit, updateAmount, assetSources, updating}) {
  const modules = modulesInFile(file).filter(m => categoryFor(m).id === category);
  const rows = file.records.filter(r => categoryFor(moduleFor(r)).id === category);
  return <div className="cmp-records">
    {rows.map(r => {
      const account = totals?.investment_accounts?.[r.id];
      const holding = totals?.investment_accounts?.[r.details?.investment_account_id];
      const value = account ? account.total : holding?.pending_ids.includes(r.id) ? null : comparableAmount(r, totals);
      const inheritance = assetSources.get(r.id);
      const quickAmount = canEdit && !inheritance && ["Cash","Loan","Property","Super","Other asset"].includes(r.kind) && r.units == null && r.price == null;
      return <div key={r.id} className="cmp-record-block"><button className="cmp-record" type="button" disabled={!canEdit} onClick={() => edit(r)}>
        <span><b>{r.name}</b><small>{r.subtype || r.kind}</small>
          <AssetStatus inheritance={inheritance} record={r} showReason />
        </span>
        <span className="cmp-record-value">{updating ? "Updating…" : totals ? (value == null ? positionAmount(value) : money(value)) : "—"}
          <small>{["Income","Expense"].includes(r.kind) ? "AUD / month" : "AUD"}</small></span>
        {canEdit && <Icon name="edit" size={14} />}
      </button>
        {quickAmount && <label className="cmp-quick-amount">Recorded balance ({r.details?.currency || "AUD"})
          <input type="number" step="any" aria-label={r.name + " recorded balance"} value={r.amount ?? ""}
            onChange={e => updateAmount(r.id,e.target.value === "" ? null : e.target.value)} />
        </label>}
      </div>;
    })}
    {!rows.length && <p className="cmp-empty">No records in this category.</p>}
    <label className="field cmp-add-record"><span>Add a record</span><select disabled={!canEdit} value="" onChange={e => {
      const module = modules.find(m => m.id === e.target.value);
      if (module) edit({create:true,kind:module.kind,subtype:module.types[0],as_of:file.as_of});
    }}>
      <option value="">Choose record type…</option>
      {modules.filter(m => m.types.length).map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
    </select></label>
  </div>;
}

import React, { useRef, useState } from "react";
import { Field, Icon, Modal } from "../../shared/ui";
import { today, uid } from "../../shared/format";
import { isInvestmentAccount, recordSections, subtypes } from "./recordFields";
import { AssetOverride } from "./AssetOverride";
import { assetChanges } from "./assetInheritance";
import { moduleFor } from "./fileModules";
import { entryHint, entryValue, recordEntry } from "./recordEntry";
import "./record-editor.css";

function draftFor(record) {
  const draft = record.create
    ? {
        id: uid(),
        name: "",
        kind: record.kind,
        subtype: record.subtype || subtypes[record.kind][0],
        as_of: record.as_of || today(),
        frequency: record.frequency || "Monthly",
        source: "",
        notes: "",
        details: { currency: "AUD", ...record.details },
      }
    : { ...record, details: { ...record.details } };
  if (isInvestmentAccount(draft))
    draft.details.valuation_method ||= "Statement total";
  // Older files stored the security or related expense account in the shared link.
  if (
    ["Income", "Expense", "Loan"].includes(draft.kind) &&
    draft.related &&
    !draft.details.linked_asset_id
  ) {
    draft.details.linked_asset_id = draft.related;
  }
  return draft;
}

const base = (key) => key.startsWith("record.");
const valueOf = (record, key) =>
  base(key) ? record[key.slice(7)] : record.details[key];

function originalHint(source, spec, candidates) {
  const original = valueOf(source, spec.key);
  let value = original;
  if (original == null || original === "") value = "Not recorded";
  else if (spec.type === "link") value = candidates.find(r => r.id === original)?.name || "Unavailable record";
  else if (spec.type === "confirmation") value = original ? "Yes" : "No";
  else if (["record.amount", "record.reserved", "available_balance"].includes(spec.key)) {
    value = (source.details.currency || "AUD") + " " + Number(original).toLocaleString("en-AU", {
      minimumFractionDigits: 2, maximumFractionDigits: 2,
    });
  } else if (spec.optionLabels) value = spec.optionLabels[original] || original;
  return "Source · " + value;
}

function changeClassification(current, kind, subtype, fileKind, fileEditor) {
  const next = { ...current, kind, subtype, details: { ...current.details } };
  const fields = (r) =>
    recordSections(r, fileKind, fileEditor).flatMap((group) =>
      group.fields.map((f) => f.key),
    );
  const available = new Set(fields(next));
  for (const key of fields(current)) {
    if (!available.has(key)) {
      if (base(key)) delete next[key.slice(7)];
      else delete next.details[key];
    }
  }
  if (current.subtype === "Employment" && next.subtype !== "Employment")
    delete next.details.employer_super;
  if (
    next.kind !== current.kind ||
    (!available.has("linked_asset_id") && !available.has("record.related"))
  ) {
    delete next.related;
    delete next.details.linked_asset_id;
  }
  next.frequency ||= "Monthly";
  if (isInvestmentAccount(next))
    next.details.valuation_method ||= "Statement total";
  return next;
}

function needsConfirmation(key, draft) {
  const d = draft.details;
  if (key === "record.amount")
    return (
      !(draft.units != null && draft.price != null) &&
      !(
        draft.kind === "Income" &&
        (d.net_amount != null || d.gross_amount != null)
      )
    );
  if (key === "ownership_pct") return d.ownership_basis === "Whole asset";
  if (key === "fx_rate" || key === "fx_date")
    return d.currency && d.currency !== "AUD";
  if (key === "amount_basis") return draft.kind === "Income";
  if (key === "tax_withheld") return d.amount_basis === "Gross";
  if (key === "employer_super") return d.employer_super_applies === true;
  if (key === "super_account_id" && draft.subtype === "Employment")
    return d.employer_super_applies === true || Number(d.salary_sacrifice) > 0;
  if (key === "record.rate")
    return draft.kind === "Loan" || draft.subtype === "Term deposit";
  if (key === "record.maturity")
    return ["Term deposit", "Bonds"].includes(draft.subtype);
  return false;
}

function Control({ spec, value, onChange, candidates = [], pending = false }) {
  const {
    label,
    type,
    options,
    optionLabels,
    required,
    min,
    max,
    step,
    maxLength,
    pattern,
    placeholder,
  } = spec;
  const common = {
    required,
    "data-field": spec.key,
    disabled: spec.disabled,
    "data-pending": pending || undefined,
    value: value ?? "",
    onChange: (e) => onChange(e.target.value),
  };
  let input;
  if (type === "select" || type === "link" || type === "confirmation") {
    const entries =
      type === "link"
        ? candidates.filter(spec.accepts).map((r) => [r.id, r.name])
        : type === "confirmation"
          ? [
              ["true", "Yes"],
              ["false", "No"],
            ]
          : options.map((option) => [
              String(option),
              optionLabels?.[option] || option,
            ]);
    const unknown =
      value != null &&
      value !== "" &&
      !entries.some(([id]) => id === String(value));
    const additional = new Set(spec.otherOptions || []);
    const option = ([id, title]) => <option key={id} value={id}>{title}</option>;
    input = (
      <select
        {...common}
        onChange={(e) =>
          onChange(
            type === "confirmation" && e.target.value !== ""
              ? e.target.value === "true"
              : e.target.value,
          )
        }
      >
        {!required && (
          <option value="">
            {type === "link" ? "Select a record" : "Not recorded"}
          </option>
        )}
        {unknown && (
          <option value={String(value)}>
            {type === "link"
              ? "Previously linked record unavailable"
              : String(value)}
          </option>
        )}
        {entries.filter(([id]) => !additional.has(id)).map(option)}
        {additional.size > 0 && (
          <optgroup label="Other types">
            {entries.filter(([id]) => additional.has(id)).map(option)}
          </optgroup>
        )}
      </select>
    );
  } else if (type === "textarea") {
    input = <textarea {...common} rows={2} maxLength={4000} />;
  } else {
    input = (
      <input
        {...common}
        type={type}
        min={min}
        max={max}
        step={step}
        readOnly={spec.readOnly}
        maxLength={maxLength || (type === "text" ? 4000 : undefined)}
        pattern={pattern}
        placeholder={placeholder}
        onChange={(e) =>
          onChange(
            spec.key === "currency"
              ? e.target.value.toUpperCase()
              : e.target.value,
          )
        }
      />
    );
  }
  return (
    <Field
      label={label}
      span={spec.span}
      hint={spec.originalHint || (pending ? "Pending · needed for this calculation" : spec.hint)}
    >
      {input}
    </Field>
  );
}

function RepeatingFields({ spec, value, onChange, changed }) {
  const rows = value || [];
  const datesOnly = spec.type === "dates";
  const columns = datesOnly
    ? [{ key: "date", label: "Payment date", type: "date", required: true }]
    : spec.columns;
  const setCell = (i, key, val) =>
    onChange(
      rows.map((row, idx) =>
        idx !== i ? row : datesOnly ? val : { ...row, [key]: val || null },
      ),
    );
  return (
    <div className="record-repeat">
      <div className="record-repeat-head">
        <h4>{spec.label}{changed && " · Changed from source"}</h4>
        <button
          type="button"
          className="back-link"
          onClick={() => onChange([...rows, datesOnly ? "" : {}])}
        >
          <Icon name="plus" size={14} /> Add {spec.singular}
        </button>
      </div>
      {rows.map((row, i) => (
        <fieldset className="record-repeat-row" key={i}>
          <legend>
            {spec.singular} {i + 1}
          </legend>
          <div className="form-grid">
            {columns.map((column) => (
              <Control
                key={column.key}
                spec={column}
                value={datesOnly ? row : row[column.key]}
                onChange={(val) => setCell(i, column.key, val)}
              />
            ))}
          </div>
          <button
            type="button"
            className="back-link"
            onClick={() => onChange(rows.filter((_, idx) => idx !== i))}
          >
            Remove {spec.singular} {i + 1}
          </button>
        </fieldset>
      ))}
    </div>
  );
}

function payloadFor(draft) {
  const data = {
    ...draft,
    name: draft.name.trim(),
    source: draft.source || "",
    notes: draft.notes || "",
  };
  for (const key of [
    "amount",
    "reserved",
    "rate",
    "years",
    "price",
    "units",
    "related",
    "maturity",
  ]) {
    // Numeric strings go directly to Decimal on the server, preserving entered precision.
    data[key] = data[key] === "" || data[key] == null ? null : data[key];
  }
  data.details = Object.fromEntries(
    Object.entries(draft.details).filter(
      ([, value]) => value != null && value !== "",
    ),
  );
  if (["Income", "Expense", "Loan"].includes(data.kind) && data.related) {
    data.related = data.details.linked_asset_id || null;
  }
  return data;
}

export function RecordEditor({
  record,
  inheritance,
  linkTo,
  client,
  fileKind,
  fileEditor = false,
  saveLabel = "Save record",
  save,
  onClose,
}) {
  const [draft, setDraft] = useState(() => {
    const initial = draftFor(record);
    if (linkTo) initial.details.investment_account_id = linkTo;
    return initial;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [overriding, setOverriding] = useState(Boolean(linkTo));
  const [resetPending, setResetPending] = useState(false);
  const [reasonInput, setReasonInput] = useState(null);
  const reason = reasonInput ?? inheritance?.reason ?? "";
  const source = inheritance?.source;
  const changes = inheritance ? assetChanges(source || record, draft) : [];
  const locked = inheritance && !overriding;
  const canSave = !inheritance || resetPending || (overriding && !inheritance.loading &&
    (assetChanges(record, draft).length > 0 || (changes.length > 0 && reason !== inheritance.reason)));
  const activeSave = useRef(false);
  const formRef = useRef(null);
  const { quick, more } = recordEntry(draft, fileKind, {
    creating: record.create, inherited: Boolean(inheritance), fileEditor,
  });
  const candidates = client.records.filter((r) => r.id !== draft.id);
  const summary = entryValue(draft);

  function renderFields(fields) {
    return (
      <fieldset className="form-grid record-fields" disabled={locked || busy}>
        {fields.map(spec => {
          const { key } = spec;
          const value = valueOf(draft, key);
          const onChange = val => update(key, val);
          const changed = source && changes.some(change => change.key === key);
          if (["list", "dates"].includes(spec.type)) {
            return <RepeatingFields key={key} {...{spec, value, onChange, changed}} />;
          }
          const fixed = inheritance && ["record.kind", "record.subtype", "currency"].includes(key);
          return (
            <Control
              key={key}
              spec={{
                ...spec,
                disabled: spec.disabled || fixed,
                originalHint: changed ? originalHint(source, spec, candidates) : undefined,
              }}
              pending={needsConfirmation(key, draft) && (value == null || value === "")}
              value={key === "record.amount" && spec.readOnly
                ? (Number(draft.units) * Number(draft.price)).toFixed(2) : value}
              candidates={candidates}
              onChange={onChange}
            />
          );
        })}
      </fieldset>
    );
  }

  function update(key, value) {
    if (locked) return;
    setError("");
    setDraft((current) => {
      if (key === "record.kind")
        return changeClassification(
          current,
          value,
          subtypes[value][0],
          fileKind,
          fileEditor,
        );
      if (key === "record.subtype")
        return changeClassification(
          current,
          current.kind,
          value,
          fileKind,
          fileEditor,
        );
      if (key === "record.units" || key === "record.price") {
        const updated = { ...current, [key.slice(7)]: value };
        const complete = (r) =>
          r.units != null &&
          r.units !== "" &&
          r.price != null &&
          r.price !== "";
        if (complete(current) || complete(updated)) updated.amount = null;
        return updated;
      }
      if (base(key)) return { ...current, [key.slice(7)]: value };
      if (key === "employer_super_applies") {
        const details = { ...current.details, [key]: value };
        if (value !== true || current.details.employer_super_applies !== true)
          delete details.employer_super;
        return { ...current, details };
      }
      return { ...current, details: { ...current.details, [key]: value } };
    });
  }

  function showInvalid(input, message) {
    if (message) setError(message);
    requestAnimationFrame(() => {
      input.focus();
      input.reportValidity();
    });
  }

  async function submit(e) {
    e.preventDefault();
    if (activeSave.current || !canSave) return;
    if (inheritance && changes.length && !reason.trim()) {
      return showInvalid(formRef.current.querySelector(".asset-override input"), "Enter an override reason for this plan.");
    }
    const invalid = formRef.current.querySelector("input:invalid, select:invalid, textarea:invalid");
    if (invalid) return showInvalid(invalid);
    if (!draft.name.trim())
      return showInvalid(
        formRef.current.querySelector('[data-field="record.name"]'),
        "Enter a record name.",
      );
    const data = payloadFor(draft);
    if (inheritance) {
      // This branch owns the assumption. The parent's evidence stays in its
      // frozen version and is restored along with the original values.
      const basis = changes.length ? reason.trim() : (source || record).details.assumption_source;
      if (basis) data.details.assumption_source = basis;
      else delete data.details.assumption_source;
    }
    if (
      isInvestmentAccount(draft) &&
      draft.details.valuation_method === "Holdings total"
    )
      data.amount = null;
    activeSave.current = true;
    setBusy(true);
    setError("");
    try {
      await save(data);
    } catch (ex) {
      setError(ex.message);
    } finally {
      activeSave.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal
      title={(record.create ? "Add " : inheritance ? "Review " : "Edit ") +
        (moduleFor(draft)?.add || "financial record")}
      subtitle={draft.subtype}
      onClose={() => {
        if (!activeSave.current) onClose();
      }}
      wide
    >
      <form
        className="record-editor"
        ref={formRef}
        noValidate
        onSubmit={submit}
      >
        {inheritance && <AssetOverride
          {...{inheritance, changes, busy, reason, resetPending}}
          editing={overriding}
          onReason={value => {setReasonInput(value); setError("");}}
          onOverride={() => {
            setOverriding(true);
            setResetPending(false);
            requestAnimationFrame(() => formRef.current?.querySelector(".asset-override input")?.focus());
          }}
          onReset={() => {
            setDraft(draftFor(source));
            setOverriding(false);
            setReasonInput("");
            setResetPending(Boolean(inheritance.changed));
            setError("");
            formRef.current.querySelector(".record-editor-body").scrollTop = 0;
          }}
        />}
        <div className="record-editor-body">
          <section aria-labelledby="record-quick">
            <h3 id="record-quick">Quick entry</h3>
            <p className="record-editor-hint">{locked && !resetPending
              ? "Choose Override to change this record in this plan only."
              : entryHint(draft)}</p>
            {renderFields(quick)}
          </section>
          <hr />
          <section aria-labelledby="record-all">
            <h3 id="record-all">All fields</h3>
            {more.map(({title, fields}) => (
              <section className="record-detail-group" key={title}>
                <h4>{title}</h4>
                {title === "Evidence & notes" && source?.details.assumption_source &&
                  <p className="record-editor-hint">Source basis · {source.details.assumption_source}</p>}
                {renderFields(fields)}
              </section>
            ))}
          </section>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          {summary && <span className="record-entry-value">{summary}</span>}
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button className="btn primary" disabled={busy || !canSave}>
            {busy ? "Saving…" : saveLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

import React, { useState } from "react";
import { api } from "../../shared/api";
import { Field, Icon, Modal } from "../../shared/ui";
import { money, shortDate, uid } from "../../shared/format";

const routes = {
  Transfer: ["cash", "cash"],
  "Loan repayment": ["cash", "loan"],
  "Super withdrawal": ["super", "cash"],
  "Super rollover": ["super", "super"],
  "Investment purchase": ["cash", "investment"],
  "Investment sale": ["investment", "cash"],
  "Card purchase": [null, "card"],
  "Card repayment": ["cash", "card"],
  Income: [null, "cash"],
  Expense: ["cash", null],
};
const eligible = {
  cash: (r) => r.kind === "Cash" && !r.subtype.toLowerCase().includes("term"),
  loan: (r) => r.kind === "Loan",
  super: (r) => r.kind === "Super",
  investment: (r) =>
    r.kind === "Investments" && r.subtype !== "Investment account",
  card: (r) => r.kind === "Loan" && r.subtype.toLowerCase().includes("card"),
};
const amountText = (v) =>
  new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(
    v,
  );

function MovementForm({ file, clientId, save, close }) {
  const [draft, setDraft] = useState({
    id: uid(),
    date: file.as_of,
    kind: "Transfer",
    amount: "",
    fee: "",
    note: "",
    source_id: "",
    target_id: "",
    tax_treatment: "Non-taxable",
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const update = (name, value) =>
    setDraft((old) => ({ ...old, [name]: value }));
  const changeKind = (kind) =>
    setDraft((old) => ({
      ...old,
      kind,
      source_id: "",
      target_id: "",
      flow_record_id: "",
      source_fx_rate: "",
      target_fx_rate: "",
      book_value: "",
      tax_treatment: [
        "Transfer",
        "Loan repayment",
        "Card repayment",
        "Super rollover",
        "Investment purchase",
      ].includes(kind)
        ? "Non-taxable"
        : "Unreviewed",
    }));
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const event = {
      ...draft,
      source_id: draft.source_id || null,
      target_id: draft.target_id || null,
      flow_record_id: draft.flow_record_id || null,
      fee: draft.fee || 0,
      book_value: draft.book_value || null,
      source_fx_rate: draft.source_fx_rate || null,
      target_fx_rate: draft.target_fx_rate || null,
    };
    try {
      const result = await api(
        "/clients/" + clientId + "/movement-preview",
        "POST",
        { file, event },
      );
      await save(result);
      close();
    } catch (ex) {
      setError(ex.message);
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Add cash movement"
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field label="Movement type">
            <select
              value={draft.kind}
              onChange={(e) => changeKind(e.target.value)}
            >
              {Object.keys(routes).map((kind) => (
                <option key={kind}>{kind}</option>
              ))}
            </select>
          </Field>
          <Field label="Posting date">
            <input
              required
              type="date"
              min={file.kind === "Plan" ? file.as_of : undefined}
              max={file.kind === "Actual" ? file.as_of : undefined}
              value={draft.date}
              onChange={(e) => update("date", e.target.value)}
            />
          </Field>
          {routes[draft.kind].map((type, i) => {
            if (!type) return null;
            const key = i ? "target_id" : "source_id",
              rate = i ? "target_fx_rate" : "source_fx_rate";
            const options = file.records
              .filter(eligible[type])
              .filter((r) => r.id !== draft[i ? "source_id" : "target_id"]);
            const currency = options.find((r) => r.id === draft[key])?.details
              ?.currency;
            return (
              <React.Fragment key={key}>
                <Field
                  label={i ? "Receiving account" : "Paying account"}
                  hint={
                    !options.length
                      ? "Add an eligible " +
                        type +
                        " account in Financial records first."
                      : undefined
                  }
                >
                  <select
                    required
                    value={draft[key]}
                    onChange={(e) => update(key, e.target.value)}
                  >
                    <option value="">Choose an account</option>
                    {options.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </Field>
                {currency && currency !== "AUD" && (
                  <Field
                    label={
                      (i ? "Receiving" : "Paying") +
                      " FX rate (AUD per " +
                      currency +
                      ")"
                    }
                  >
                    <input
                      type="number"
                      required
                      min="0.00000001"
                      step="any"
                      value={draft[rate] ?? ""}
                      onChange={(e) => update(rate, e.target.value)}
                    />
                  </Field>
                )}
              </React.Fragment>
            );
          })}
          <Field
            label={
              draft.kind.includes("repayment")
                ? "Principal repaid (AUD)"
                : "Movement amount (AUD)"
            }
          >
            <input
              type="number"
              required
              min=".01"
              step=".01"
              value={draft.amount}
              onChange={(e) => update("amount", e.target.value)}
            />
          </Field>
          <Field label="Fee (AUD)">
            <input
              type="number"
              min="0"
              step=".01"
              placeholder="0.00"
              value={draft.fee}
              onChange={(e) => update("fee", e.target.value)}
            />
          </Field>
          {draft.kind.startsWith("Investment") && (
            <Field
              label="Carrying value of parcel (AUD)"
              hint="Client’s share at the file valuation price. Review any tax cost lots in the investment record."
            >
              <input
                type="number"
                min=".01"
                step=".01"
                required={draft.kind === "Investment sale"}
                value={draft.book_value || ""}
                onChange={(e) => update("book_value", e.target.value)}
              />
            </Field>
          )}
          {["Income", "Expense"].includes(draft.kind) &&
            file.records.some((r) => r.kind === draft.kind) && (
              <Field
                label="Matching income or expense record"
                hint="Link the same payment to count it once on this date."
              >
                <select
                  value={draft.flow_record_id || ""}
                  onChange={(e) => update("flow_record_id", e.target.value)}
                >
                  <option value="">Separate payment</option>
                  {file.records
                    .filter((r) => r.kind === draft.kind)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                </select>
              </Field>
            )}
          <Field
            label="Tax treatment of amount"
            hint={
              draft.kind === "Investment sale"
                ? "Enter any reviewed net capital gain under Tax & retirement."
                : undefined
            }
          >
            <select
              value={draft.tax_treatment}
              onChange={(e) => update("tax_treatment", e.target.value)}
            >
              {[
                "Unreviewed",
                "Non-taxable",
                ...(draft.kind === "Income" ? ["Assessable income"] : []),
                ...(["Expense", "Card purchase"].includes(draft.kind)
                  ? ["Deductible expense"]
                  : []),
              ].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
          <Field span label="Evidence or assumption">
            <textarea
              maxLength={1000}
              value={draft.note}
              onChange={(e) => update("note", e.target.value)}
            />
          </Field>
        </div>
        <p className="form-hint">
          {draft.date === file.as_of
            ? "Saving posts this entry to the opening balances. Enter only amounts those balances do not already include."
            : draft.date < file.as_of
              ? "This past payment is already reflected in the snapshot balance."
              : "This entry will post on its scheduled date in the plan forecast."}{" "}
          Record a payment once across recurring records and movements.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" disabled={busy} className="btn" onClick={close}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy}>
            {busy
              ? "Saving…"
              : draft.date === file.as_of
                ? "Post movement"
                : draft.date < file.as_of
                  ? "Record past payment"
                  : "Schedule movement"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function Movements({ file, clientId, save, allowEdit = true }) {
  const [adding, setAdding] = useState(false);
  const accounts = Object.fromEntries(file.records.map((r) => [r.id, r.name]));
  const ordered = [...(file.events || [])].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  return (
    <section className="panel movements-panel">
      <header className="panel-head">
        <div>
          <h2>Cash movements</h2>
          <p className="subline">
            One entry links the accounts on both sides of a payment.
          </p>
        </div>
        {allowEdit && (
          <button className="btn" onClick={() => setAdding(true)}>
            <Icon name="plus" size={15} />
            Add movement
          </button>
        )}
      </header>
      {ordered.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Posting date",
                  "Movement",
                  "From",
                  "To",
                  "Amount · AUD",
                  "Fee · AUD",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ordered.map((e) => (
                <tr key={e.id}>
                  <td>
                    {shortDate(e.date)}
                    <small>
                      {e.date > file.as_of
                        ? "Scheduled"
                        : "In opening balances"}
                    </small>
                  </td>
                  <td>
                    {e.kind}
                    <small>
                      {e.tax_treatment}
                      {e.note && " · " + e.note}
                    </small>
                  </td>
                  <td>{accounts[e.source_id] || "External"}</td>
                  <td>{accounts[e.target_id] || "External"}</td>
                  <td className="money-cell">{amountText(e.amount)}</td>
                  <td className="money-cell">
                    {Number(e.fee) ? amountText(e.fee) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="movement-empty">
          <h3>No movements recorded</h3>
          <p>
            Record a transfer, repayment or withdrawal to see where the money
            went.
          </p>
        </div>
      )}
      {adding && (
        <MovementForm
          {...{ file, clientId, save }}
          close={() => setAdding(false)}
        />
      )}
    </section>
  );
}

export function MovementTrail({ file, record }) {
  if (!record) return null;
  const movements = (file.events || []).filter(
    (e) => e.source_id === record.id || e.target_id === record.id,
  );
  const names = Object.fromEntries(file.records.map((r) => [r.id, r.name]));
  const details = record.details || {};
  return (
    <details className="record-trace">
      <summary>
        {file.name} · {details.evidence_status || record.source || "View basis"}
      </summary>
      <p>
        {record.source || "Source pending"} · {shortDate(record.as_of)}
        {details.ownership_pct != null
          ? " · " + Number(details.ownership_pct) + "% ownership"
          : ""}
      </p>
      {record.notes && <p>{record.notes}</p>}
      {details.evidence_reference && <p>{details.evidence_reference}</p>}
      {details.assumption_source && <p>{details.assumption_source}</p>}
      {movements.map((e) => (
        <p key={e.id}>
          {shortDate(e.date)} · {e.kind} · {money(e.amount)} ·{" "}
          {names[e.source_id] || "External"} →{" "}
          {names[e.target_id] || "External"}
        </p>
      ))}
    </details>
  );
}

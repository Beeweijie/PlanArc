import React, { useState } from "react";
import { Field } from "../../shared/ui";
import { shortDate } from "../../shared/format";
import { AssetStatus } from "./AssetOverride";
import { isInvestmentAccount } from "./recordFields";

const holdingTypes = [
  "Exchange-traded fund",
  "Shares",
  "Managed fund",
  "Bonds",
  "Brokerage cash",
];
const aud = new Intl.NumberFormat("en-AU", {
  style: "currency",
  currency: "AUD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const amount = (value) => (value == null ? "Pending" : aud.format(value));

export function InvestmentAccount({
  account,
  file,
  totals,
  edit,
  linkHolding,
  assetSources,
}) {
  const [selection, setSelection] = useState("");
  const [action, setAction] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const summary = totals?.investment_accounts?.[account.id];
  const holdings = file.records.filter(
    (r) => r.details?.investment_account_id === account.id,
  );
  const available = file.records.filter(
    (r) =>
      (r.kind === "Investments" || r.subtype === "Brokerage cash") &&
      !isInvestmentAccount(r) &&
      !r.details?.investment_account_id,
  );
  const statement = account.details?.valuation_method !== "Holdings total";
  const difference = summary?.difference;
  const discrepancy = difference != null && Number(difference) < 0;
  function choose(value) {
    setAction(value);
    setSelection(value === "new" ? holdingTypes[0] : "");
    setError("");
  }
  async function submit(event) {
    event.preventDefault();
    if (!selection || busy) return;
    if (action === "new") {
      const defaults = {};
      for (const key of [
        "holder",
        "ownership_type",
        "ownership_basis",
        "ownership_pct",
        "currency",
        "fx_rate",
        "fx_date",
      ]) {
        if (account.details?.[key] != null)
          defaults[key] = account.details[key];
      }
      edit({
        create: true,
        kind: selection === "Brokerage cash" ? "Cash" : "Investments",
        subtype: selection,
        as_of: account.as_of,
        details: { ...defaults, investment_account_id: account.id },
      });
      choose("");
      return;
    }
    setBusy(true);
    try {
      await linkHolding(selection, account.id);
      choose("");
    } catch (ex) {
      setError(ex.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="investment-account">
      <header>
        <div>
          <h3>{account.name}</h3>
          <AssetStatus inheritance={assetSources.get(account.id)} record={account} />
          <small>
            {[account.details?.holder, shortDate(account.as_of)]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </div>
        <button className="link" onClick={() => edit(account)}>
          Edit account
        </button>
      </header>
      <dl className="reconciliation-values">
        <div>
          <dt>{statement ? "Statement total" : "Account value"}</dt>
          <dd>{amount(statement ? summary?.statement : summary?.total)}</dd>
        </div>
        <div>
          <dt>Classified holdings</dt>
          <dd>{amount(summary?.classified)}</dd>
        </div>
        {statement && (
          <div>
            <dt>{discrepancy ? "Over statement" : "Unclassified"}</dt>
            <dd>
              {amount(difference == null ? null : Math.abs(Number(difference)))}
            </dd>
          </div>
        )}
      </dl>
      <p
        className={
          discrepancy
            ? "reconciliation-status discrepancy"
            : "reconciliation-status"
        }
      >
        <strong>{summary?.status || "Loading"}</strong>
        {discrepancy &&
          " · Check the statement and linked holdings to confirm net worth."}
        {summary?.status === "Breakdown pending" &&
          Number(difference) > 0 &&
          " · The unclassified amount is included in this account’s value."}
      </p>
      {holdings.length > 0 && (
        <ul
          className="linked-holdings"
          aria-label={"Holdings in " + account.name}
        >
          {holdings.map((r) => (
            <li key={r.id}>
              <div>
                <button className="text-name" onClick={() => edit(r)}>
                  {r.name}
                </button>
                <AssetStatus inheritance={assetSources.get(r.id)} record={r} />
                <small>
                  {r.subtype} · {shortDate(r.as_of)}
                </small>
              </div>
              <span>
                {r.as_of !== account.as_of
                  ? "Valuation date differs"
                  : summary?.pending_ids.includes(r.id)
                    ? "Valuation pending"
                    : amount(totals?.record_amounts?.[r.id])}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="account-holding-actions">
        <button className="btn" onClick={() => choose("new")} disabled={busy}>
          Add holding
        </button>
        {available.length > 0 && (
          <button
            className="link"
            onClick={() => choose("link")}
            disabled={busy}
          >
            Link existing holding
          </button>
        )}
      </div>
      {action && (
        <form onSubmit={submit} className="account-link-form">
          <Field
            label={action === "new" ? "Holding type" : "Holding in this file"}
          >
            <select
              value={selection}
              onChange={(e) => setSelection(e.target.value)}
              required
            >
              {action === "new" ? (
                holdingTypes.map((t) => <option key={t}>{t}</option>)
              ) : (
                <>
                  <option value="">Choose a holding</option>
                  {available.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} · {r.subtype} · {shortDate(r.as_of)}
                    </option>
                  ))}
                </>
              )}
            </select>
          </Field>
          <button className="btn primary" disabled={!selection || busy}>
            {action === "new" ? "Continue" : "Link holding"}
          </button>
          <button
            className="link"
            type="button"
            onClick={() => choose("")}
            disabled={busy}
          >
            Cancel
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </article>
  );
}

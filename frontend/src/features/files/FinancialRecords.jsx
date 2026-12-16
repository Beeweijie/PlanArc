import React, { useEffect, useState } from "react";
import { Icon } from "../../shared/ui";
import { money, shortDate } from "../../shared/format";
import { types } from "./recordTypes";
import { comparableAmount, displayAmount, positionAmount } from "./financialPosition";
import { categoryFor, fileCategories, inRecordView, moduleFor, moduleIsEmptyConfirmed, recordDestination, recordView, subtypeOptions } from "./fileModules";
import "./plan-records.css";
import { InvestmentAccount } from "./InvestmentAccounts";
import { SuperReview } from "../planning/RetirementPayments";
import { isCommonRecordType } from "./recordFields";
import { AssetStatus } from "./AssetOverride";

const SuperDesk = React.lazy(()=>import("../super/SuperDesk").then(m=>({default:m.SuperDesk})));

const currency = (r, value) =>
  value == null
    ? "—"
    : new Intl.NumberFormat("en-AU", {
        style: "currency",
        currency: r.details?.currency || "AUD",
        maximumFractionDigits: 4,
      }).format(value);
const pct = (value) => (value == null ? "—" : Number(value) + "%");
const interest = ["Interest rate", (r) => pct(r.rate)];
const maturity = [
  "Maturity date",
  (r) => (r.maturity ? shortDate(r.maturity) : "—"),
];
const units = [
  "Units held",
  (r) =>
    r.units == null
      ? "—"
      : Number(r.units).toLocaleString("en-AU", { maximumFractionDigits: 8 }),
];
const unitPrice = ["Unit price", (r) => currency(r, r.price)];
const bankName = [
  "Settlement account",
  (r, accounts) => accounts.get(r.details?.payment_account_id)?.name || "—",
];
const share = ["Client’s share", (r) => pct(r.details?.ownership_pct)];
const frequency = ["Frequency", (r) => r.frequency || "—"];
const employerSuper = ["Employer super", (r) => {
  if (r.subtype !== "Employment") return "—";
  const { employer_super_applies: applies, employer_super: amount } = r.details || {};
  if (applies == null) return "Not recorded";
  if (!applies) return "No";
  return amount == null ? "Yes · amount pending" : "Yes · " + currency(r, amount) + " per pay";
}];
const columns = {
  cash: [["Account holder", (r) => r.details?.holder || "—"], interest],
  "property-other": [share, ["Annual change", (r) => pct(r.details?.growth_rate)]],
  investments: [units, unitPrice],
  debts: [interest, ["Contract payment", (r) => currency(r, r.details?.payment_amount)]],
  "bank-accounts": [
    ["Account holder", (r) => r.details?.holder || "—"],
    interest,
    ["Reserved", (r) => currency(r, r.reserved)],
  ],
  "offset-accounts": [
    [
      "Linked loan",
      (r, accounts) =>
        accounts.get(r.related || r.details?.linked_asset_id)?.name || "—",
    ],
    ["Offset", (r) => pct(r.details?.offset_pct)],
  ],
  "term-deposits": [interest, maturity],
  "cash-on-hand": [
    ["Held by", (r) => r.details?.holder || "—"],
    ["Set aside", (r) => currency(r, r.reserved)],
  ],
  "brokerage-cash": [
    [
      "Investment account",
      (r, accounts) =>
        accounts.get(r.details?.investment_account_id)?.name || "—",
    ],
    ["Set aside", (r) => currency(r, r.reserved)],
  ],
  property: [["Location", (r) => r.details?.address || "—"], share],
  shares: [units, unitPrice],
  etfs: [units, unitPrice],
  "managed-funds": [units, unitPrice],
  bonds: [["Coupon rate", (r) => pct(r.details?.coupon_rate)], maturity],
  super: [
    ["Fund", (r) => r.details?.fund_name || "—"],
    ["Investment option", (r) => r.details?.investment_option || "—"],
  ],
  "other-assets": [
    share,
    ["Disposal costs", (r) => currency(r, r.details?.selling_costs)],
  ],
  loans: [
    interest,
    ["Remaining term", (r) => (r.years ? r.years + " years" : "—")],
  ],
  "personal-loans": [
    interest,
    ["Contract payment", (r) => currency(r, r.details?.payment_amount)],
  ],
  "credit-cards": [
    interest,
    ["Credit limit", (r) => currency(r, r.details?.credit_limit)],
  ],
  overdrafts: [
    interest,
    ["Credit limit", (r) => currency(r, r.details?.credit_limit)],
  ],
  income: [
    ["Gross / net", (r) => r.details?.amount_basis || "Unconfirmed"],
    frequency,
  ],
  expenses: [frequency, bankName],
};

function holdingAmount(r, totals) {
  const account =
    totals?.investment_accounts?.[r.details?.investment_account_id];
  return account?.pending_ids.includes(r.id)
    ? null
    : comparableAmount(r, totals);
}

function IncomeFundLink({ income, fund, edit }) {
  if (fund?.kind !== "Super") return null;
  const label = income.subtype === "Employment" ? "Receiving fund" : "Linked fund";
  return (
    <button className="record-fund-link" onClick={() => edit(fund)}>
      {label} · {fund.name}
    </button>
  );
}

function ModuleRecords({ rows, active, file, totals, prefs, edit, assetSources }) {
  const isFlow = active.section === "Income & expenses";
  const accounts = new Map(file.records.map((r) => [r.id, r]));
  const fields = [...(columns[active.id] || [units, unitPrice])];
  const cashBreakdown = active.id === "cash" && prefs.cash;
  if (cashBreakdown) {
    fields.push(
      ["Set aside · AUD", r => r.subtype === "Term deposit" ? "—"
        : displayAmount(totals?.cash_accounts?.[r.id]?.reserved)],
      ["Available · AUD", r => r.subtype === "Term deposit" ? "At maturity"
        : displayAmount(totals?.cash_accounts?.[r.id]?.available, "Pending")],
    );
  }
  if (active.id === "income" && rows.some(r => r.subtype === "Employment"))
    fields.push(employerSuper);
  return (
    <div className="table-scroll">
      <table className={"module-record-table" + (cashBreakdown ? " cash-records" : "")}>
        <thead>
          <tr>
            <th scope="col">Record</th>
            {fields.map(([label]) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
            <th scope="col">
              {isFlow ? "Monthly average" : "Client balance"} · AUD
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <button className="text-name" onClick={() => edit(r)}>
                  {r.name}
                </button>
                <small>
                  {[
                    prefs.type && r.subtype,
                    r.kind === "Cash" && r.details?.product_reference,
                    accounts.get(r.details?.investment_account_id)?.name,
                    prefs.date && r.as_of && shortDate(r.as_of),
                    prefs.source && (r.details?.evidence_status || r.source),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
                <AssetStatus inheritance={assetSources.get(r.id)} record={r} />
                {r.kind === "Income" && (
                  <IncomeFundLink income={r} fund={accounts.get(r.details?.super_account_id)} edit={edit} />
                )}
              </td>
              {fields.map(([label, render]) => (
                <td key={label}>{render(r, accounts)}</td>
              ))}
              <td>
                <strong>{cashBreakdown
                  ? displayAmount(holdingAmount(r, totals), "Pending")
                  : positionAmount(holdingAmount(r, totals))}</strong>
                {(isFlow ||
                  (r.details?.currency && r.details.currency !== "AUD")) &&
                  r.amount != null && (
                    <small>
                      {currency(r, r.amount)}
                      {isFlow && " · " + r.frequency}
                    </small>
                  )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ModuleDetail({
  assetSources,
  active,
  subtype,
  overview,
  showTypeFilter,
  rows,
  file,
  totals,
  prefs,
  edit,
  markEmpty,
  linkHolding,
  clientId,
  navigate,
}) {
  const [status, setStatus] = useState({ busy: false, error: "" });
  const visible = subtype ? rows.filter((r) => r.subtype === subtype) : rows;
  const choices = subtypeOptions(active, rows);
  const confirmed = !overview && !rows.length && moduleIsEmptyConfirmed(file, active);
  const values = visible.map((r) => holdingAmount(r, totals));
  const missing = values.filter((v) => v == null).length;
  const known = values.reduce((sum, v) => sum + (v ?? 0), 0);
  const isFlow = active.section === "Income & expenses";
  const liquidAccounts = active.id === "cash" && prefs.cash
    ? visible.filter(r => r.subtype !== "Term deposit")
    : [];
  function add() {
    edit({
      create: true,
      kind: active.kind,
      subtype: subtype || active.types[0],
    });
  }
  async function confirm() {
    setStatus({ busy: true, error: "" });
    try {
      await markEmpty(active, !confirmed);
      setStatus({ busy: false, error: "" });
    } catch (e) {
      setStatus({ busy: false, error: e.message });
    }
  }
  return (
    <section
      className="file-module-detail"
      aria-labelledby="active-file-module"
    >
      <header className="module-title">
        <div>
          <h2 id="active-file-module">{showTypeFilter ? active.label : subtype || active.label}</h2>
          <p>
            {visible.length || subtype || overview
              ? visible.length + (visible.length === 1 ? " record" : " records")
              : confirmed
                ? "Confirmed none"
                : "Not collected"}
          </p>
        </div>
        {active.types.length > 0 && (
          <button className="btn primary" onClick={add}>
            <Icon name="plus" size={16} />
            Add {active.add}
          </button>
        )}
      </header>
      {showTypeFilter && choices.length > 1 && (
        <label className="module-type-filter">
          Record type
          <select value={subtype} onChange={(e) => navigate(recordDestination(active.id, e.target.value))}>
            <option value="">All types</option>
            {choices.filter(s => isCommonRecordType(active.kind, s)).map((s) => (
              <option key={s}>{s}</option>
            ))}
            {choices.some(s => !isCommonRecordType(active.kind, s)) && (
              <optgroup label="Other types">
                {choices.filter(s => !isCommonRecordType(active.kind, s)).map(s => <option key={s}>{s}</option>)}
              </optgroup>
            )}
          </select>
        </label>
      )}
      {active.id === "investment-accounts" && visible.length ? (
        <>
          <p className="account-values-caption">Client share in AUD</p>
          {visible.map((account) => (
            <InvestmentAccount
              key={account.id}
              {...{ account, file, totals, edit, linkHolding, assetSources }}
            />
          ))}
        </>
      ) : visible.length ? (
        <>
          <ModuleRecords
            rows={visible}
            {...{ active, file, totals, prefs, edit, assetSources }}
          />
          <div className="module-subtotal">
            <span>
              {missing
                ? "Known subtotal"
                : subtype
                  ? "Selected type total"
                  : overview ? (active.id === "investments" ? "Holdings total" : "Category total") : "Module total"}
              {isFlow && " per month"}
            </span>
            <strong>
              {missing === values.length ? "Pending" : active.id === "cash" && prefs.cash ? displayAmount(known) : money(known)}
            </strong>
          </div>
          {missing > 0 && (
            <p className="module-help">
              {missing} {missing === 1 ? "record needs" : "records need"} a
              confirmed amount or a matching valuation date.
            </p>
          )}
        </>
      ) : (
        <div className="module-empty">
          <Icon name={types[active.kind].icon} size={25} />
          <h3>
            {confirmed
              ? "None recorded for this client"
              : subtype
                ? "No records of this type"
                : "No records yet"}
          </h3>
          <p>
            {confirmed
              ? "The adviser has confirmed this module has no holdings or payments."
              : subtype
                ? "Add a record of the selected type or choose another type."
                : overview
                  ? "Add the first record or choose a record type on the left."
                  : "Add the first record or confirm that this category is empty."}
          </p>
          {!overview && !subtype && !rows.length && (
            <button className="link" disabled={status.busy} onClick={confirm}>
              {confirmed
                ? "Mark as not collected"
                : isFlow
                  ? "Confirm no payments"
                  : "Confirm none held"}
            </button>
          )}
        </div>
      )}
      {liquidAccounts.length > 0 && (
        <p className="module-help">
          Liquid cash {liquidAccounts.some(r => totals?.cash_accounts?.[r.id]?.balance == null)
            ? "Pending" : displayAmount(totals?.cash, "Pending")}
          {" · "}Set aside {liquidAccounts.some(r => r.reserved == null)
            ? "Pending" : displayAmount(totals?.reserve, "Pending")}
          {" · "}Available after reserves {displayAmount(totals?.available_cash, "Pending")}
        </p>
      )}
      {active.id === "super" && !subtype && <SuperReview key={file.id+"-"+file.version} clientId={clientId} file={file} open={() => navigate("retirement")} />}
      {status.error && (
        <p role="alert" className="error">
          {status.error}
        </p>
      )}
    </section>
  );
}

const allLabels = {
  cash: "All cash accounts",
  "property-other": "All property & other",
  investments: "All holdings",
  super: "All super accounts",
  debts: "All debts",
  income: "All income",
  expenses: "All expenses",
};

function categoryLocationKey(clientId, fileId, categoryId) {
  return "folio.record-view." + JSON.stringify([clientId, fileId, categoryId]);
}

export function FinancialRecords({
  assetSources,
  clientId,
  updateWorkspace,
  file,
  totals,
  prefs,
  modules,
  view,
  navigate,
  edit,
  compare,
  markEmpty,
  linkHolding,
}) {
  const { category, active, overview, subtype } = view;
  const destination = recordDestination(active.id, subtype);
  useEffect(() => {
    try {
      sessionStorage.setItem(categoryLocationKey(clientId, file.id, category.id), destination);
    } catch { /* URL navigation also works when browser storage is unavailable. */ }
  }, [clientId, file.id, category.id, destination]);
  const grouped = new Map(modules.map((m) => [m.id, []]));
  for (const r of file.records) grouped.get(moduleFor(r).id).push(r);
  const categoryModules = modules.filter(m => categoryFor(m).id === category.id);
  const singleModule = categoryModules.length === 1;
  const allRows = file.records.filter(r => inRecordView(r, { category, overview: true }));
  const rows = overview ? allRows : grouped.get(active.id);
  const links = [{ label: allLabels[category.id], to: category.id, count: allRows.length, common: true }];
  if (singleModule) {
    for (const type of subtypeOptions(active, rows)) {
      links.push({
        label: type, to: recordDestination(active.id, type),
        count: rows.filter(r => r.subtype === type).length, common: isCommonRecordType(active.kind, type),
      });
    }
  } else {
    for (const m of categoryModules) {
      links.push({
        label: m.label, to: m.id, count: grouped.get(m.id).length,
        common: m.types.some(type => isCommonRecordType(m.kind, type)),
      });
    }
  }
  const selectedLink = singleModule ? destination : active.id;
  const otherLinks = links.filter(link => !link.common);
  function renderLink(link) {
    return (
      <button key={link.to} type="button" aria-current={link.to === selectedLink ? "page" : undefined}
        onClick={() => navigate(link.to)}>
        <span>{link.label}</span>
        <small aria-label={link.count + " records"}>{link.count}</small>
      </button>
    );
  }
  function chooseCategory(next) {
    if (next.id === category.id) return;
    let target = next.id;
    try {
      const saved = sessionStorage.getItem(categoryLocationKey(clientId, file.id, next.id));
      if (saved) {
        const restored = recordView(file, modules, saved);
        if (restored.category.id === next.id) target = recordDestination(restored.active.id, restored.subtype);
      }
    } catch { /* Use the category overview when browser storage is unavailable. */ }
    navigate(target);
  }
  return (
    <>
      <div className="file-module-toolbar">
        <nav
          aria-label="Financial record categories"
          className="file-domain-switch"
        >
          {fileCategories.map((c) => (
            <button
              type="button"
              key={c.id}
              aria-pressed={c.id === category.id}
              onClick={() => chooseCategory(c)}
            >
              {c.tab}
            </button>
          ))}
        </nav>
        {compare && (
          <button className="link" onClick={compare}>
            <Icon name="compare" size={15} />
            Compare files
          </button>
        )}
      </div>
      {active.id==="super" && <React.Suspense fallback={<p role="status">Loading Super options…</p>}>
        <SuperDesk key={file.id} {...{clientId,file,totals,updateWorkspace}}/>
      </React.Suspense>}
      <div className="panel file-module-layout">
        <nav
          aria-label={category.tab + " record types"}
          className="file-module-rail"
        >
          <p className="rail-title">Record types</p>
          {links.filter(link => link.common).map(renderLink)}
          {otherLinks.length > 0 && (
            <div className="other-record-types">
              <p className="rail-title">Other types</p>
              {otherLinks.map(renderLink)}
            </div>
          )}
        </nav>
        <ModuleDetail
          assetSources={assetSources}
          key={destination}
          showTypeFilter={!singleModule && !overview}
          {...{ active, subtype, overview, rows, file, totals, prefs, edit, markEmpty, linkHolding, clientId, navigate }}
        />
      </div>
    </>
  );
}

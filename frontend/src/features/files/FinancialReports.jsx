import React, { useEffect, useState } from "react";
import { AssetMix } from "./PositionCharts";
import { moduleFor, modulesInFile } from "./fileModules";
import { comparableAmount, displayAmount, financialPosition } from "./financialPosition";
import { api } from "../../shared/api";
import { shortDate } from "../../shared/format";
import "./financial-reports.css";

function Metric({ label, value, empty, note }) {
  return (
    <div className="file-metric">
      <dt>{label}</dt>
      <dd className={value == null ? "metric-unknown" : undefined}>
        {displayAmount(value, empty)}
      </dd>
      {note && <small>{note}</small>}
    </div>
  );
}

export function CashFlowReport({ file, clientId, navigate, edit }) {
  const [months, setMonths] = useState(1);
  const [load, setLoad] = useState(null);
  const [retry, setRetry] = useState(0);
  const plan = file.kind === "Plan";
  const url =
    "/clients/" +
    encodeURIComponent(clientId) +
    "/files/" +
    encodeURIComponent(file.id) +
    "/cash-summary?months=" +
    months;
  const key = url + "/" + file.version + "/" + retry;
  useEffect(() => {
    let current = true;
    api(url).then(
      (data) => {
        if (current) setLoad({ key, data });
      },
      (error) => {
        if (current) setLoad({ key, error: error.message });
      },
    );
    return () => {
      current = false;
    };
  }, [url, key]);
  const result = load?.key === key ? load : null;
  const data = result?.data;
  const empty = plan ? "Pending" : "Not recorded";
  return (
    <section
      className="panel file-report"
      aria-label={plan ? "Projected cash flow" : "Recorded cash flow"}
    >
      <div className="summary-heading">
        <h2>{plan ? "Projected cash flow" : "Recorded cash flow"}</h2>
        <span>
          {data?.start && shortDate(data.start) + " – " + shortDate(data.end)}
        </span>
        <label className="summary-period">
          <select
            aria-label="Cash flow period"
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
          >
            {[1, 3, 12].map((n) => (
              <option key={n} value={n}>
                {plan ? "Next" : "Last"} {n === 1 ? "month" : n + " months"}
              </option>
            ))}
          </select>
        </label>
      </div>
      {result?.error ? (
        <p role="alert">
          {result.error}{" "}
          <button className="link" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </button>
        </p>
      ) : !data ? (
        <p role="status">Loading cash flow…</p>
      ) : (
        <>
          <dl className="file-metrics">
            <Metric label="Cash inflow" value={data.inflow} empty={empty} />
            <Metric label="Cash outflow" value={data.outflow} empty={empty} />
            <Metric label="Net cash flow" value={data.net} empty="Pending" />
            <Metric
              label="Interest received"
              value={data.interest_received}
              empty={empty}
            />
            <Metric
              label="Interest paid"
              value={data.interest_paid}
              empty={empty}
            />
          </dl>
          {data.notes?.length > 0 && (
            <section className="flow-notes">
              <h4>
                Review incomplete cash flows ({data.notes.length})
              </h4>
              <ul>
                {data.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </section>
          )}
          <div className="summary-tools">
            <span>Interest is included in the cash flows.</span>
            <button className="link" onClick={() => navigate("income")}>
              Income records
            </button>
            <button className="link" onClick={() => navigate("expenses")}>
              Expense records
            </button>
            <button
              className="link"
              onClick={() =>
                edit({
                  create: true,
                  kind: "Income",
                  subtype: "Interest",
                  frequency: "Once",
                })
              }
            >
              Add interest received
            </button>
            <button
              className="link"
              onClick={() =>
                edit({
                  create: true,
                  kind: "Expense",
                  subtype: "Loan interest",
                  frequency: "Once",
                })
              }
            >
              Add interest paid
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export function PlanPosition({ file, totals, prefs }) {
  if (!prefs.net && !prefs.cash) return null;
  const position = financialPosition(file.records, totals, file.confirmed_empty_groups);
  const debt = position.groups.find((g) => g.key === "Loan").value;
  const assetsRecorded = position.groups.some(
    (g) =>
      !g.monthly && g.key !== "Loan" && (g.members.length || g.confirmedEmpty),
  );
  const cashRows = Object.values(totals?.cash_accounts || {});
  const cash = cashRows.some((r) => r.balance == null) ? null : position.cash;
  const available = cash == null ? cash : totals?.available_cash;
  return (
    <section className="panel file-report" aria-label="Financial position">
      <div className="summary-heading">
        <h2>Financial position</h2>
        <span>{file.as_of && "As at " + shortDate(file.as_of)} · AUD</span>
      </div>
      <dl className="file-metrics">
        {prefs.net && (
          <>
            <Metric
              label="Net worth"
              value={position.worth}
              empty={position.worth === null ? "Pending" : "Not recorded"}
              note={
                position.worth == null
                  ? ""
                  : debt === undefined
                    ? "Liabilities not confirmed"
                    : !assetsRecorded
                      ? "Assets not confirmed"
                      : ""
              }
            />
            <Metric
              label="Total assets"
              value={assetsRecorded ? position.assets : undefined}
              empty={totals?.incomplete_assets ? "Pending" : "Not recorded"}
            />
            <Metric
              label="Total liabilities"
              value={debt}
              empty={debt === null ? "Pending" : "Not recorded"}
            />
          </>
        )}
        {prefs.cash && (
          <>
            <Metric
              label="Cash balance"
              value={cash}
              empty={cash === null ? "Pending" : "Not recorded"}
            />
            <Metric
              label="Available cash"
              value={available}
              empty={cashRows.length ? "Pending" : "Not recorded"}
            />
          </>
        )}
      </dl>
    </section>
  );
}

export function AssetAllocation({ file, totals, navigate }) {
  const groups = new Map();
  for (const record of file.records) {
    const module = moduleFor(record);
    if (module.section !== "Assets") continue;
    if (!groups.has(module.id)) groups.set(module.id, []);
    groups.get(module.id).push(comparableAmount(record, totals));
  }
  if (!groups.size) return null;
  const items = modulesInFile(file).filter(m => groups.has(m.id)).map(m => {
    const values = groups.get(m.id);
    return {
      id: m.id,
      key: m.coverage,
      label: m.id === "investment-accounts" ? "Unclassified in investment accounts" : m.label,
      value: !totals || values.some(v => v == null) ? null : values.reduce((sum, v) => sum + v, 0),
    };
  });
  const total = totals && !totals.incomplete_assets ? Number(totals.assets) : null;
  return (
    <details className="panel overview-details">
      <summary>Asset allocation</summary>
      <AssetMix ranked navigate={navigate} total={total} items={items} />
    </details>
  );
}

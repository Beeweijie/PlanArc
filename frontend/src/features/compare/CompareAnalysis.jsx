import React, { useEffect, useState } from "react";
import { api } from "../../shared/api";
import { money, shortDate } from "../../shared/format";
import { positionMeasures } from "../files/financialPosition";

function MetricRow({ label, left, right, aligned = true }) {
  const display = (v) => (v == null ? "Pending" : money(v));
  const diff =
    left == null || right == null || !aligned
      ? null
      : Number(right) - Number(left);
  return (
    <tr>
      <td>{label}</td>
      <td>{display(left)}</td>
      <td>{display(right)}</td>
      <td>{diff == null ? "—" : (diff >= 0.5 ? "+" : "") + money(diff)}</td>
    </tr>
  );
}
function Header({ files }) {
  return (
    <thead>
      <tr>
        <th>Measure</th>
        {files.map((f) => (
          <th key={f.id}>
            {f.name}
            <small>
              {f.kind} · {shortDate(f.as_of)}
            </small>
          </th>
        ))}
        <th>Right − left</th>
      </tr>
    </thead>
  );
}
export function CompareAnalysis({ files, results }) {
  const [left, right] = results.map((r) => r?.planning);
  const lt = left?.tax,
    rt = right?.tax,
    lr = left?.retirement,
    rr = right?.retirement;
  const fy = lt && rt && lt.financial_year === rt.financial_year;
  const dateMatch =
    lr?.retirement_date && lr.retirement_date === rr?.retirement_date;
  const basisMatch =
    dateMatch &&
    lr?.basis_date === rr?.basis_date &&
    lr?.horizon_end === rr?.horizon_end;
  const a = results[0]?.ending_position,
    b = results[1]?.ending_position;
  return (
    <details className="panel analysis-table">
      <summary className="analysis-summary">
        Tax, retirement and projected balances
      </summary>
      <p className="analysis-caption">
        Amounts are compared when the financial year, projection date or
        retirement assumptions use matching periods and dollar bases.
      </p>
      <div className="table-scroll">
        <table>
          <Header files={files} />
          <tbody>
            <tr>
              <th colSpan="4">
                Personal tax · {lt?.financial_year || "Pending"} /{" "}
                {rt?.financial_year || "Pending"}
              </th>
            </tr>
            {[
              ["Taxable income", "taxable_income"],
              ["Personal tax liability", "personal_tax"],
              ["Tax already paid", "tax_paid"],
              ["Balance payable (+) / refund (−)", "balance_due"],
              ["Super contributions tax", "super_tax"],
              ["After-tax cash", "after_tax_cash"],
            ].map(([label, k]) => (
              <MetricRow
                key={k}
                {...{ label }}
                left={lt?.[k]}
                right={rt?.[k]}
                aligned={fy}
              />
            ))}
            <tr>
              <th colSpan="4">Retirement</th>
            </tr>
            {[
              [
                "Annual spending · retirement-date AUD",
                "target_nominal",
                dateMatch,
              ],
              [
                "First-year withdrawal needed · retirement-date AUD",
                "required_draw",
                dateMatch,
              ],
              ["Required capital · today’s AUD", "target_capital", basisMatch],
              ["Closing capital · today’s AUD", "closing_capital", basisMatch],
            ].map(([label, k, aligned]) => (
              <MetricRow
                key={k}
                {...{ label, aligned }}
                left={lr?.[k]}
                right={rr?.[k]}
              />
            ))}
            {files.every((f) => f.kind === "Plan") && (
              <>
                <tr>
                  <th colSpan="4">
                    Forecast end · {a?.date ? shortDate(a.date) : "Pending"} /{" "}
                    {b?.date ? shortDate(b.date) : "Pending"}
                  </th>
                </tr>
                {positionMeasures.map(([label, k]) => (
                  <MetricRow
                    key={k}
                    {...{ label }}
                    left={a?.[k]}
                    right={b?.[k]}
                    aligned={!!a?.date && a.date === b?.date}
                  />
                ))}
              </>
            )}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function PlanReview({ files, clientId, results, expanded=false }) {
  const [open, setOpen] = useState(expanded),
    [response, setResponse] = useState(null);
  const plan = files.find((f) => f.kind === "Plan"),
    actual = files.find((f) => f.kind === "Actual");
  const [attempt, setAttempt] = useState(0);
  const request =
    open && plan && actual ? JSON.stringify({ plan, actual }) : null;
  useEffect(() => {
    if (!request) return;
    let active = true;
    const timer = setTimeout(() => {
      api(
        "/clients/" + clientId + "/reconciliation",
        "POST",
        JSON.parse(request),
      ).then(
        (data) => {
          if (active) setResponse({ request, data });
        },
        (error) => {
          if (active) setResponse({ request, error: error.message });
        },
      );
    }, 160);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [request, clientId, attempt]);
  if (!plan || !actual) return null;
  const current = response?.request === request ? response : null;
  const actualTotals = results[files.indexOf(actual)]?.position;
  const names = Object.fromEntries(
    [...plan.records, ...actual.records].map((r) => [r.id, r.name]),
  );
  const ids = [
    ...new Set(
      [...plan.records, ...actual.records]
        .filter((r) => !["Income", "Expense"].includes(r.kind))
        .map((r) => r.id),
    ),
  ];
  return (
    <details
      className="panel analysis-table"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="analysis-summary">
        Review the forecast against the Actual date
      </summary>
      {open &&
        (!current ? (
          <p className="analysis-caption" role="status">
            Matching the dates…
          </p>
        ) : current.error ? (
          <p className="analysis-caption" role="alert">
            {current.error}{" "}
            <button
              className="link"
              onClick={() => {
                setResponse(null);
                setAttempt((n) => n + 1);
              }}
            >
              Retry
            </button>
          </p>
        ) : !current.data.available ? (
          <p className="analysis-caption">{current.data.reason}</p>
        ) : (
          <>
            <p className="analysis-caption">
              Projected and recorded client balances on{" "}
              {shortDate(actual.as_of)}. Rows match by their original record ID.
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Account</th>
                    {files.map((f) => (
                      <th key={f.id}>
                        {f.name}
                        <small>
                          {f.kind === "Plan" ? "Forecast" : "Recorded"}
                        </small>
                      </th>
                    ))}
                    <th>Right − left</th>
                  </tr>
                </thead>
                <tbody>
                  {["__net__", ...ids].map((id) => {
                    const vals = files.map((f) =>
                      f === actual
                        ? id === "__net__"
                          ? actualTotals?.incomplete_assets ||
                            actualTotals?.incomplete_debt ||
                            !actual.records.some(
                              (r) => !["Income", "Expense"].includes(r.kind),
                            )
                            ? null
                            : actualTotals?.worth
                          : actualTotals?.record_amounts?.[id]
                        : id === "__net__"
                          ? current.data.forecast.worth
                          : current.data.positions[id],
                    );
                    return (
                      <MetricRow
                        key={id}
                        label={id === "__net__" ? "Net worth" : names[id]}
                        left={vals[0]}
                        right={vals[1]}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
            {current.data.events.length > 0 && (
              <details className="forecast-notes">
                <summary>
                  Projected entries through {shortDate(actual.as_of)}
                </summary>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Entry</th>
                        <th>From</th>
                        <th>To</th>
                        <th>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {current.data.events.map((e, i) => (
                        <tr key={e.id + "-" + i}>
                          <td>{shortDate(e.date)}</td>
                          <td>{e.kind}</td>
                          <td>
                            {names[e.source_id] || e.source_id || "External"}
                          </td>
                          <td>
                            {names[e.target_id] || e.target_id || "External"}
                          </td>
                          <td>
                            {e.amount == null ? "Pending" : money(e.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
          </>
        ))}
    </details>
  );
}

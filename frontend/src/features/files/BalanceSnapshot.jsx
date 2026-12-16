import React from "react";
import { BalanceBridge } from "./PositionCharts";
import { money, shortDate } from "../../shared/format";

// Keep a real, flat forecast plottable. Use a snapshot when the only lines
// available are unchanged balances in an otherwise incomplete forecast.
export function shouldShowSnapshot(actuals, projection, categories, benchmark) {
  if (actuals.length !== 1) return false;
  if (!projection.length) return true;
  const recorded = actuals[0];
  if (benchmark.some(p => p.date > recorded.date && (p.worth != null || p.assets != null || p.super != null))) return false;
  const future = projection.filter(p => p.date > recorded.date);
  if (future.some(p => ["worth","assets","super"].some(key => p["real_" + key] != null &&
    Number(p["real_" + key]) !== Number(p[key])))) return false;
  const hasGaps = future.some(p => categories.some(({key}) => p[key] == null));
  const hasChange = projection.some(p => categories.some(({key}) =>
    p[key] != null && (recorded[key] == null || Number(p[key]) !== Number(recorded[key]))));
  return !hasChange && (!future.length || hasGaps);
}

export function BalanceSnapshot({ actual, recorded, categories, projection, selected, inspect, isBaseline, primary }) {
  const future = projection.filter(p => p.date > recorded.date);
  const forecast = future.find(p => p === selected) || future.at(-1);
  const assets = categories.filter(s => s.key !== "worth" && s.key !== "debt");
  const totalAssets = assets.every(s => recorded[s.key] != null)
    ? assets.reduce((total,s) => total + Number(recorded[s.key]), 0) : null;
  const debt = recorded.debt == null ? null : Number(recorded.debt);
  const missingRate = isBaseline && actual?.records.some(r => r.kind === "Loan" && Number(r.amount) > 0 && r.rate == null);
  const amount = value => value == null ? "Pending" : money(value);
  return <div className="balance-snapshot">
    <div className="snapshot-position">
      <p className="snapshot-as-of">Recorded {primary.label.toLowerCase()} · {shortDate(recorded.date)}</p>
      <BalanceBridge income={totalAssets} expense={debt} surplus={recorded[primary.key]==null ? null : Number(recorded[primary.key])} position/>
      <p className="snapshot-history">One actual file in the selected period.</p>
    </div>
    <div className="snapshot-details">
      <table aria-label="Recorded balances and forecast">
        <thead><tr>
          <th scope="col">Balance</th><th scope="col">Recorded <small>{shortDate(recorded.date)}</small></th>
          {forecast && <th scope="col">{isBaseline ? "Baseline forecast" : "Plan forecast"}
            <select aria-label="Forecast date" value={forecast.date} onChange={e => inspect("forecast-" + e.target.value)}>
              {future.map(p => <option key={p.date} value={p.date}>{shortDate(p.date)}</option>)}
            </select>
          </th>}
        </tr></thead>
        <tbody>{[...assets, ...categories.filter(s => s.key === "debt")].map(({key,label}) =>
          <tr key={key}><th scope="row">{label}</th>
            <td>{amount(recorded[key])}</td>
            {forecast && <td className={forecast[key] == null ? "snapshot-pending" : ""}>
              {amount(forecast[key])}
              {key === "debt" && forecast.debt != null && missingRate && <small>Carried forward · loan rate missing</small>}
            </td>}
          </tr>)}</tbody>
        <tfoot><tr><th scope="row">{primary.label}</th><td>{amount(recorded[primary.key])}</td>
          {forecast && <td>{forecast[primary.key] == null ? "Forecast pending" : money(forecast[primary.key])}</td>}
        </tr></tfoot>
      </table>
    </div>
  </div>;
}

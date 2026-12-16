export const parts = [
  ["government", "Government payments", "#267461"],
  ["other_income", "Other income", "#dfa54a"],
  ["super", "From Super", "#477bb3"],
  ["other_funds", "Other funds & cash", "#9274ab"],
  ["gap", "Shortfall", "#b14638", "hatch"],
];

export function superWithdrawal(records, draws) {
  if (!draws || !records) return null;
  const amounts = records.filter(r=>r.kind==="Super").map(r=>draws[r.id] ?? 0);
  return amounts.length ? amounts.reduce((total,v)=>total+Number(v),0) : null;
}

export function annualFigures(report, row, factor, future, records) {
  // Draws and the spending split are nominal. Goals and balances use file-date prices.
  const price = Number(row.spending_price_factor);
  const real = future ? price : factor;
  const nominal = future ? 1 : factor / price;
  // A withdrawal can remain in cash. Only the spent portion belongs in the funding stack.
  const draw = report.has_super_funding ? superWithdrawal(records,row.draws) : null;
  return {
    row, nominal, real, budget:Number(row.target)*nominal,
    draw:draw==null ? null : draw*nominal,
    carried:row.cash_carried==null ? null : Number(row.cash_carried)*nominal,
    base:Number(row.base_budget_today)*real, goals:Number(row.goals_today)*real,
    once:Number(row.one_off_today)*real,
    opening:row.year===1 && report.has_super_funding ? Number(report.opening_super_today)*real : null,
    balance:report.has_super_funding ? Number(row.super_closing_today)*real : null,
    ...Object.fromEntries(parts.map(([key])=>[key, Number(key==="gap" ? row.gap : row.spending_sources[key])*nominal])),
  };
}

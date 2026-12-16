import {shortDate} from "../../shared/format.js";
import {fileTree, libraryFiles} from "../files/fileSelection.js";

const aud = new Intl.NumberFormat("en-AU", {
  style:"currency", currency:"AUD", minimumFractionDigits:0, maximumFractionDigits:2,
});
const amount = value => value == null ? "Not set" : aud.format(value);
const percentage = value => value == null ? "Not set" : Number(value) + "%";

// Use the saved inputs at each plan's own date. No forecast or repricing here.
export function caseComparison(files) {
  const {snapshots, plans:options} = libraryFiles(files);
  const plans = fileTree([...snapshots, ...options]).map(row => row.file).filter(f => f.kind === "Plan");
  const rows = [];
  if (!plans.length) return {plans, rows};
  const settings = plans.map(p => p.planning?.retirement || {});
  function add(label, values, hint) {
    rows.push({label, values, hint, different:new Set(values).size > 1});
  }
  if (settings.some(r => r.retirement_date)) {
    add("Retirement", settings.map(r => r.retirement_date ? shortDate(r.retirement_date) :
      r.retirement_age == null ? "Not set" : "Age " + r.retirement_age));
  } else {
    add("Retirement age", settings.map(r => r.retirement_age ?? "Not set"));
  }
  add("Base annual budget", settings.map(r => amount(r.annual_target)));

  // Goal IDs can differ between meetings. Match the purpose and retirement
  // years, keeping separate instalments visible even if they share a name.
  const goals = new Map();
  settings.forEach((r, index) => {
    for (const goal of r.goals || []) {
      const name = goal.name.trim();
      const key = JSON.stringify([name.toLowerCase(), goal.start_year, goal.duration]);
      if (!goals.has(key)) {
        const period = goal.duration === 1 ? "Year " + goal.start_year :
          "Years " + goal.start_year + "–" + (goal.start_year + goal.duration - 1);
        goals.set(key, {name, period, values:plans.map(() => [])});
      }
      goals.get(key).values[index].push(amount(goal.annual_amount));
    }
  });
  for (const {name, period, values} of goals.values()) {
    add(name, values.map(v => v.length ? v.join(" + ") : "—"), period + " · annual");
  }
  add("Annual Super withdrawal", settings.map(r => r.annual_super_draw == null ?
    "As needed" : amount(r.annual_super_draw)));
  for (const [label, field] of [["Extra loan payment / month", "mortgage"], ["Investment / month", "invest"]]) {
    if (plans.some(p => Number(p[field]) > 0)) add(label, plans.map(p => amount(p[field])));
  }
  for (const [label, values] of [
    ["Investment return", plans.map(p => percentage(p.return_rate))],
    ["Retirement inflation", settings.map(r => percentage(r.inflation_pct))],
    ["Retirement net return", settings.map(r => percentage(r.net_return_pct))],
    ["Retirement years", settings.map(r => r.years ?? "Not set")],
  ]) {
    if (new Set(values).size > 1) add(label, values);
  }
  return {plans, rows};
}

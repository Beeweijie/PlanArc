import { money } from "../../shared/format.js";

export const categories = [
  { key: "Cash", label: "Liquid cash", add: "cash account" },
  { key: "Term deposit", label: "Term deposits", add: "term deposit" },
  { key: "Property", label: "Property", add: "property" },
  { key: "Investments", label: "Investments", add: "investment" },
  { key: "Super", label: "Superannuation", add: "super account" },
  { key: "Other asset", label: "Other assets", add: "other asset" },
  { key: "Loan", label: "Loans and credit", add: "loan or credit account" },
  { key: "Income", label: "Income", add: "income", monthly: true },
  { key: "Expense", label: "Expenses", add: "expense", monthly: true },
];

export function recordGroup(record) {
  return record.kind === "Cash" && record.subtype === "Term deposit"
    ? "Term deposit"
    : record.kind;
}

export function initialGroups(records) {
  const populated = new Set(records.map(recordGroup));
  return [categories.find((g) => populated.has(g.key))?.key || "Cash"];
}

const aud = new Intl.NumberFormat("en-AU", {
  style: "currency",
  currency: "AUD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
export const displayAmount = (v, empty = "Not recorded") =>
  v == null ? empty : aud.format(v);

export function positionAmount(value) {
  if (value === undefined) return "—";
  return value === null ? "Pending" : money(value);
}

export function comparableAmount(record, totals) {
  if (!record) return undefined;
  if (
    totals?.record_amounts &&
    Object.hasOwn(totals.record_amounts, record.id)
  ) {
    const value = totals.record_amounts[record.id];
    return value == null ? null : Number(value);
  }
  if (record.amount == null) return null;
  const details = record.details || {};
  if (
    Object.entries(details).some(
      ([key, value]) =>
        value != null &&
        (!Array.isArray(value) || value.length > 0) &&
        !(key === "currency" && value === "AUD"),
    )
  )
    return null;
  if (record.kind === "Income" || record.kind === "Expense") {
    const periods = {
      Weekly: 52,
      Fortnightly: 26,
      Monthly: 12,
      Quarterly: 4,
      "Half-yearly": 2,
      Annually: 1,
    };
    if (!periods[record.frequency]) return null;
    return (Number(record.amount) * periods[record.frequency]) / 12;
  }
  return Number(record.amount);
}

export function financialPosition(records, totals, confirmedEmptyGroups = []) {
  const groups = categories.map((category) => {
    const members = records.filter((r) => recordGroup(r) === category.key);
    const confirmedEmpty =
      !members.length && confirmedEmptyGroups.includes(category.key);
    const amounts = members.map((r) => comparableAmount(r, totals));
    const missing = amounts.filter((v) => v == null).length;
    const known = amounts.reduce((total, v) => total + (v ?? 0), 0);
    return {
      ...category,
      members,
      known,
      missing,
      confirmedEmpty,
      value: confirmedEmpty
        ? 0
        : !members.length || !totals
          ? undefined
          : missing
            ? null
            : known,
    };
  });
  const hasPosition =
    totals &&
    groups.some((g) => !g.monthly && (g.members.length || g.confirmedEmpty));
  return {
    groups,
    worth: !hasPosition
      ? undefined
      : totals.incomplete_assets || totals.incomplete_debt
        ? null
        : Number(totals.worth),
    assets: !hasPosition
      ? undefined
      : totals.incomplete_assets
        ? null
        : Number(totals.assets),
    cash: groups.find((g) => g.key === "Cash").value,
    surplus:
      !totals || (!records.length && !confirmedEmptyGroups.length)
        ? undefined
        : totals.cash_flow_ready
          ? Number(totals.surplus)
          : null,
  };
}

export const positionMeasures = [
  ["Net worth", "worth"],
  ["Liquid cash", "cash"],
  ["Term deposits", "deposits"],
  ["Property", "property"],
  ["Investments", "investments"],
  ["Superannuation", "super"],
  ["Other assets", "other"],
  ["Debt outstanding", "debt"],
];

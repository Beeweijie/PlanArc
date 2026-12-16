// Financial files organise records by the holding the adviser is working on.
// The stored kind and subtype continue to identify the underlying calculation.
import { subtypes } from "./recordFields";

function item(id, label, add, kind, types, section = "Assets") {
  const coverage = types[0] === "Term deposit" ? "Term deposit" : kind;
  return { id, label, add, kind, types, section, coverage };
}

export const fileModules = [
  item("bank-accounts", "Bank accounts", "bank account", "Cash", [
    "Transaction account",
    "Savings account",
  ]),
  item("offset-accounts", "Offset accounts", "offset account", "Cash", [
    "Mortgage offset",
  ]),
  item("term-deposits", "Term deposits", "term deposit", "Cash", [
    "Term deposit",
  ]),
  item("cash-on-hand", "Cash on hand", "cash balance", "Cash", [
    "Cash on hand",
  ]),
  item("brokerage-cash", "Brokerage cash", "brokerage cash balance", "Cash", [
    "Brokerage cash",
  ]),
  item("property", "Property", "property", "Property", subtypes.Property),
  item(
    "investment-accounts",
    "Investment accounts",
    "investment account",
    "Investments",
    ["Investment account"],
  ),
  item("shares", "Shares", "shareholding", "Investments", ["Shares"]),
  item("etfs", "ETFs", "ETF holding", "Investments", ["Exchange-traded fund"]),
  item("managed-funds", "Managed funds", "managed fund", "Investments", [
    "Managed fund",
  ]),
  item("bonds", "Bonds", "bond", "Investments", ["Bonds"]),
  item("super", "Superannuation", "super account", "Super", subtypes.Super),
  item(
    "other-assets",
    "Other assets",
    "asset",
    "Other asset",
    subtypes["Other asset"],
  ),
  item(
    "loans",
    "Loan accounts",
    "loan",
    "Loan",
    ["Principal and interest", "Interest only"],
    "Liabilities",
  ),
  item(
    "personal-loans",
    "Personal loans",
    "personal loan",
    "Loan",
    ["Personal loan"],
    "Liabilities",
  ),
  item(
    "credit-cards",
    "Credit cards",
    "credit card",
    "Loan",
    ["Credit card"],
    "Liabilities",
  ),
  item(
    "overdrafts",
    "Overdrafts",
    "overdraft",
    "Loan",
    ["Overdraft"],
    "Liabilities",
  ),
  item(
    "income",
    "Income",
    "income source",
    "Income",
    subtypes.Income,
    "Income & expenses",
  ),
  item(
    "expenses",
    "Expenses",
    "expense",
    "Expense",
    subtypes.Expense,
    "Income & expenses",
  ),
];

// A statement imported without an investment type must remain discoverable.
const otherInvestments = item(
  "unclassified-investments",
  "Other investments",
  "investment",
  "Investments",
  [],
);

// Single-module categories reuse the module's URL. Multi-module categories
// have their own overview and keep the existing module URLs as child views.
export const fileCategories = [
  { ...item("cash", "Cash & deposits", "cash account", "Cash", subtypes.Cash), tab: "Cash" },
  { ...item("property-other", "Property & other assets", "property", "Property", subtypes.Property), tab: "Property & other" },
  { ...item("investments", "Investment holdings", "holding", "Investments", ["Shares"]), tab: "Investments" },
  { ...fileModules.find(m => m.id === "super"), tab: "Super" },
  { ...item("debts", "Debts", "loan", "Loan", subtypes.Loan, "Liabilities"), tab: "Debts" },
  { ...fileModules.find(m => m.id === "income"), tab: "Income" },
  { ...fileModules.find(m => m.id === "expenses"), tab: "Expenses" },
];

export function categoryFor(module) {
  const kind = module.kind === "Other asset" ? "Property" : module.kind;
  return fileCategories.find(category => category.kind === kind);
}

export function subtypeOptions(module, records) {
  return [...new Set([...module.types, ...records.map(r => r.subtype).filter(Boolean)])];
}

export function recordDestination(id, subtype = "") {
  return subtype ? id + "?" + new URLSearchParams({ type: subtype }) : id;
}

export function recordView(file, modules, destination = "") {
  const [id, query] = destination.split("?");
  const module = modules.find(m => m.id === id);
  let category = module ? categoryFor(module) : fileCategories.find(c => c.id === id);
  if (!category) {
    const populated = new Set(file.records.map(r => moduleFor(r).id));
    category = categoryFor(modules.find(m => populated.has(m.id)) || modules[0]);
  }
  const active = module || modules.find(m => m.id === category.id) || category;
  const overview = !modules.includes(active);
  const requested = new URLSearchParams(query).get("type");
  const subtype = requested && !overview && (active.types.includes(requested) ||
    file.records.some(r => moduleFor(r).id === active.id && r.subtype === requested)) ? requested : "";
  return { category, active, overview, subtype };
}

export function inRecordView(record, view) {
  const module = moduleFor(record);
  if (view.overview)
    return categoryFor(module).id === view.category.id && module.id !== "investment-accounts";
  return module.id === view.active.id && (!view.subtype || record.subtype === view.subtype);
}
const fallback = {
  Cash: "bank-accounts",
  Property: "property",
  Super: "super",
  Loan: "loans",
  Income: "income",
  Expense: "expenses",
  "Other asset": "other-assets",
};

export function moduleFor(record) {
  return (
    fileModules.find(
      (m) => m.kind === record.kind && m.types.includes(record.subtype),
    ) ||
    (record.kind === "Investments"
      ? otherInvestments
      : fileModules.find((m) => m.id === fallback[record.kind]))
  );
}

export function modulesInFile(file) {
  return file.records.some((r) => moduleFor(r) === otherInvestments)
    ? [...fileModules, otherInvestments]
    : fileModules;
}

export function moduleIsEmptyConfirmed(file, module) {
  const flags = file.confirmed_empty_groups || [];
  return (
    flags.includes(module.coverage) || flags.includes("module:" + module.id)
  );
}

export function setModuleCoverage(
  file,
  module,
  confirmed,
  records = file.records,
) {
  const flags = new Set(file.confirmed_empty_groups || []);
  const peers = modulesInFile({ ...file, records }).filter(
    (m) => m.coverage === module.coverage,
  );
  if (flags.delete(module.coverage)) {
    for (const peer of peers) flags.add("module:" + peer.id);
  }
  const key = "module:" + module.id;
  if (confirmed) flags.add(key);
  else flags.delete(key);
  if (
    peers.length &&
    peers.every((peer) => flags.has("module:" + peer.id)) &&
    !records.some((r) => moduleFor(r)?.coverage === module.coverage)
  ) {
    for (const peer of peers) flags.delete("module:" + peer.id);
    flags.add(module.coverage);
  }
  return [...flags];
}

import { isAsset, isInvestmentAccount, isOrdinaryBank, recordSections } from "./recordFields.js";

const balance = ["record.amount", "record.as_of"];
const available = ["available_balance", "record.reserved"];
const interest = ["record.rate", "interest_frequency"];
const bank = ["record.name", "product_reference", ...balance];
const property = ["record.name", "address", ...balance, "ownership_basis", "ownership_pct"];
const rental = [...property, "rent_amount", "rent_frequency"];
const holding = ["record.name", "symbol", "record.units", "record.price", "record.as_of", "investment_account_id"];
const fund = ["fund_name", "record.name", ...balance];
const personal = ["record.name", "record.as_of", "record.amount", "acquired_date"];
const interestValue = ["record.name", "record.as_of", "record.amount", "liquidity_terms"];

// Order is row-major. Each pair of adjacent controls shares a row.
const quickFields = {
  "Transaction account": [...bank, ...available],
  "Savings account": [...bank, ...interest, ...available],
  "Mortgage offset": [...bank, "record.related", "offset_pct", ...available],
  "Term deposit": [...bank, ...interest, "start_date", "record.maturity"],
  "Cash on hand": ["record.name", "record.as_of", "record.amount", "record.reserved"],
  "Brokerage cash": ["record.name", "investment_account_id", ...balance, ...available],
  "Owner occupied": property,
  "Investment property": rental,
  "Mixed use": rental,
  Land: property,
  Vehicle: personal,
  Valuables: personal,
  "Private business": ["record.name", "record.as_of", "record.amount", "ownership_basis", "ownership_pct", "liquidity_terms"],
  "Trust interest": interestValue,
  "Other asset": interestValue,
  "Investment account": ["record.name", "product_reference", "valuation_method", "record.as_of", "record.amount", "holding_account"],
  Shares: holding,
  "Exchange-traded fund": holding,
  "Managed fund": holding,
  Bonds: ["record.name", "investment_account_id", "record.units", "record.price", "record.as_of", "record.maturity", "coupon_rate", "face_value"],
  Accumulation: [...fund, "investment_option", "annual_fee"],
  "Account-based pension": [...fund, "drawdown_amount", "drawdown_frequency", "first_payment_date", "payment_account_id"],
  "Defined benefit": [...fund, "release_evidence", "record.source"],
};

const hasValue = value => value != null && value !== "";

function quickKeys(record, creating) {
  const { kind, subtype, details = {} } = record;
  if (isAsset(record) && Object.hasOwn(quickFields, subtype)) {
    const keys = [...quickFields[subtype]];
    if (creating) keys.splice(2, 0, "record.subtype", "holder");
    return keys;
  }
  // Keep the existing core inputs for debts, income, expenses and older imports.
  const keys = ["record.name", "record.subtype", ...balance, "record.frequency",
    "amount_basis", "valuation_method", "ownership_basis", "currency", "record.source"];
  if (kind === "Income" && details.amount_basis === "Gross") keys.push("tax_withheld");
  if (details.ownership_basis === "Whole asset") keys.push("ownership_pct");
  if (details.currency && details.currency !== "AUD") keys.push("fx_rate", "fx_date");
  return keys;
}

function quickLabel(record, spec, inherited) {
  const { kind, subtype } = record;
  if (spec.key === "record.name") {
    if (subtype === "Cash on hand") return "Cash description";
    if (subtype === "Vehicle") return "Make, model & year";
    if (kind === "Super" && subtype === "Defined benefit") return "Membership reference";
    if (kind === "Cash" || kind === "Super" || isInvestmentAccount(record)) return "Account name";
    if (kind === "Investments") return "Holding name";
    if (kind === "Property") return "Property name";
    if (kind === "Other asset") return "Asset name";
  }
  if (spec.key === "record.amount") {
    const currency = record.details?.currency || "AUD";
    if (subtype === "Term deposit") return "Principal (" + currency + ")";
    if (kind === "Super" && subtype === "Defined benefit") return "Confirmed capital value (" + currency + ")";
    if (kind === "Cash") return (inherited ? "Opening balance" : "Balance") + " (" + currency + ")";
    if (kind === "Other asset") return "Market value (" + currency + ")";
  }
  if (spec.key === "record.as_of" && kind === "Cash") return subtype === "Cash on hand" ? "Count date" : "Balance date";
  if (spec.key === "record.as_of" && (kind === "Super" || isInvestmentAccount(record))) return "Statement date";
  if (spec.key === "record.subtype" && kind === "Cash") return "Account type";
  if (spec.key === "symbol" && subtype === "Managed fund") return "Fund code";
  if (spec.key === "record.units" && subtype === "Shares") return "Shares held";
  if (spec.key === "record.price" && subtype === "Shares") return spec.label.replace("Unit price", "Price per share");
  if (spec.key === "payment_account_id" && subtype === "Account-based pension") return "Receiving account";
  return spec.label;
}

// Consume the original field definitions once. Conditional controls, link
// filters and validation are shared by Actual, Plan and the Compare editor.
export function recordEntry(record, fileKind, {creating = false, inherited = false, fileEditor = true} = {}) {
  const sections = recordSections(record, fileKind, fileEditor);
  const fields = new Map(sections.flatMap(group => group.fields.map(f => [f.key, f])));
  const details = record.details || {};
  // Keep existing values visible even when an older file omits the controlling field.
  if (isAsset(record) && details.ownership_basis !== "Whole asset" && !hasValue(details.ownership_pct)) {
    fields.delete("ownership_pct");
  }
  if (record.subtype === "Term deposit" && !details.maturity_action?.startsWith("Renew") &&
      !hasValue(details.renewal_rate) && !hasValue(details.renewal_months)) {
    fields.delete("renewal_rate");
    fields.delete("renewal_months");
  }
  const take = keys => keys.flatMap(key => {
    const field = fields.get(key);
    if (!field) return [];
    fields.delete(key);
    return [field];
  });
  const quick = take(quickKeys(record, creating)).map(spec => ({
    ...spec, label: quickLabel(record, spec, inherited), span: spec.type === "textarea",
  }));
  const more = [];
  function group(title, keys) {
    const controls = take(keys);
    if (controls.length) more.push({title, fields: controls});
  }
  if (inherited) fields.delete("assumption_source"); // Shown once as the override reason.
  if (isOrdinaryBank(record) || record.subtype === "Brokerage cash") {
    group("Interest & fees", [...interest, "payment_account_id", "annual_fee", "rate_conditions",
      "rate_basis", "interest_basis", "day_count", "accrued_interest"]);
  }
  if (record.subtype === "Term deposit") {
    group("At maturity", ["maturity_action", "payment_account_id", "renewal_rate", "renewal_months"]);
  }
  if (record.kind === "Property") {
    if (["Investment property", "Mixed use"].includes(record.subtype)) {
      group("Rent & expenses", ["operating_cost_amount", "first_payment_date", "payment_account_id", "start_date", "end_date", "custom_dates"]);
    }
    group("Property use & valuation", ["acquired_date", "growth_rate", "property_periods"]);
  }
  if (record.kind === "Investments" && !isInvestmentAccount(record)) {
    if (record.subtype === "Bonds") {
      group("Coupon & accrued interest", ["payment_frequency", "first_payment_date", "custom_dates",
        "accrued_interest", "price_basis", "payment_account_id"]);
    }
    group("Holding value", ["record.amount", "cost_base", "return_basis", "growth_rate"]);
  }
  if (record.kind === "Other asset") group("Valuation", ["acquired_date", "cost_base", "growth_rate", "residual_value", "liquidity_terms", "payment_account_id"]);
  if (record.kind === "Super") {
    if (record.subtype === "Account-based pension") {
      group("Pension terms", ["minimum_drawdown", "tax_withheld", "custom_dates", "investment_option", "growth_rate"]);
    }
    if (record.subtype === "Accumulation") {
      group("Super contributions", ["employer_contribution", "payment_frequency", "personal_contribution",
        "contribution_received_date", "personal_contribution_deduction", "deduction_acknowledged", "fund_tax_rate"]);
    }
    group("Fund details", ["investment_option", "annual_fee", "annual_insurance", "growth_rate", "return_tax_basis",
      "fund_earnings_tax_rate", "fees_in_return", "covered_fees", "pension_access_date", "release_evidence"]);
  }
  const last = ["Ownership & currency", "Tax details", "Evidence & notes"];
  const classification = take(["record.kind", "record.subtype"]);
  const ownership = take(["holder", "ownership_type", "ownership_basis", "ownership_pct", "currency", "fx_rate", "fx_date"]);
  for (const section of sections) {
    if (last.includes(section.title)) continue;
    group(section.title, section.fields.map(f => f.key));
  }
  for (const title of last) {
    const section = sections.find(s => s.title === title);
    const controls = take(section?.fields.map(f => f.key) || []);
    if (title === "Ownership & currency") controls.unshift(...ownership);
    if (controls.length) more.push({title, fields: controls});
  }
  if (classification.length) more.push({title: "Classification", fields: classification});
  return {quick, more};
}

export function entryHint(record) {
  if (isInvestmentAccount(record)) return record.details?.valuation_method === "Holdings total"
    ? "The balance comes from linked holdings valued on this date."
    : "Enter the statement total, including any holdings you will link later.";
  if (record.subtype === "Mortgage offset") return "Link the mortgage here. Keep the full loan balance in Debts.";
  if (record.kind === "Super" && record.subtype === "Defined benefit") return "Enter only a capital value provided by the scheme. Record regular payments in Income.";
  if (record.kind === "Investments") return "Enter the units and price, or enter the amount under Holding value below.";
  if (record.kind === "Cash" && record.subtype !== "Term deposit") return "Enter 0 if nothing is set aside. Leave unconfirmed amounts blank.";
  return "Leave unconfirmed amounts blank. Enter 0 for a confirmed zero.";
}

export function entryValue(record) {
  if (!isAsset(record)) return "";
  const d = record.details || {};
  const currency = d.currency || "AUD";
  if (!/^[A-Z]{3}$/.test(currency)) return "Check the currency code.";
  const money = n => currency + " " + n.toLocaleString("en-AU", {minimumFractionDigits: 2, maximumFractionDigits: 2});
  if (isInvestmentAccount(record) && d.valuation_method === "Holdings total") return "Value from linked holdings";
  if (currency !== "AUD" && (!hasValue(d.fx_date) || !(Number(d.fx_rate) > 0))) return "AUD value pending · check exchange rate and date";
  if (record.subtype === "Mortgage offset" && !record.related) return "Offset pending · select a linked loan";
  if (record.kind === "Investments" && hasValue(record.units) && hasValue(record.price)) return "Holding value · " + money(record.units * record.price);
  if (!hasValue(record.amount)) return "Value pending";
  if (d.ownership_basis === "Whole asset") return hasValue(d.ownership_pct)
    ? "Client’s portion · " + money(record.amount * d.ownership_pct / 100) : "Client’s share pending";
  if (record.kind === "Cash" && record.subtype !== "Term deposit") {
    const available = hasValue(d.available_balance) ? d.available_balance : record.amount;
    return hasValue(record.reserved) ? "Available after reserve · " + money(available - record.reserved) : "Available cash pending";
  }
  return "Value · " + money(Number(record.amount));
}

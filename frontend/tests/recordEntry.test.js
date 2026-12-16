import { test } from "node:test";
import assert from "node:assert/strict";
import { recordEntry, entryValue } from "../src/features/files/recordEntry.js";
import { isAsset, recordSections, subtypes } from "../src/features/files/recordFields.js";
import { assetChanges, assetInheritance } from "../src/features/files/assetInheritance.js";

const records = Object.entries(subtypes).flatMap(([kind, types]) =>
  types.map(subtype => ({
    id: kind + "-" + subtype, kind, subtype, name: subtype, amount: 5000,
    details: {
      currency: "USD", ownership_basis: "Whole asset", maturity_action: "Renew principal",
      rent_frequency: "Custom", drawdown_frequency: "Custom", payment_frequency: "Custom",
    },
  })));
const assets = records.filter(isAsset);
const keys = fields => fields.map(f => f.key);
const allKeys = layout => keys([...layout.quick, ...layout.more.flatMap(group => group.fields)]);

test("Quick entry and All fields expose each applicable control exactly once", () => {
  assert.equal(assets.length, 23);
  for (const record of records) {
    for (const fileKind of ["Actual", "Plan"]) {
      const expected = recordSections(record, fileKind, true).flatMap(group => keys(group.fields));
      for (const creating of [false, true]) {
        const layout = recordEntry(record, fileKind, {creating});
        const fields = allKeys(layout);
        assert.deepEqual(fields.sort(), [...new Set(expected)].sort(), record.id);
        assert.equal(new Set(layout.more.map(group => group.title)).size, layout.more.length, record.id);
        assert.ok(keys(layout.quick).includes("record.name"));
        if (creating) assert.ok(keys(layout.quick).includes("record.subtype"));
        assert.ok(layout.more.every(group => group.fields.length));
      }
    }
  }
});

test("primary fields follow the asset type and the remaining controls stay below", () => {
  const quick = subtype => keys(recordEntry(assets.find(r => r.subtype === subtype), "Actual").quick);
  assert.deepEqual(quick("Transaction account"), ["record.name", "product_reference", "record.amount",
    "record.as_of", "available_balance", "record.reserved"]);
  assert.deepEqual(quick("Savings account").slice(4, 6), ["record.rate", "interest_frequency"]);
  assert.deepEqual(quick("Investment property").slice(-2), ["rent_amount", "rent_frequency"]);
  assert.deepEqual(quick("Shares").slice(2, 4), ["record.units", "record.price"]);
  assert.deepEqual(quick("Account-based pension").slice(-2), ["first_payment_date", "payment_account_id"]);
  for (const record of assets) {
    const actual = recordEntry(record, "Actual");
    const plan = recordEntry(record, "Plan", {inherited: true});
    assert.deepEqual(keys(actual.quick), keys(plan.quick));
    assert.deepEqual(allKeys(plan), allKeys(actual).filter(key => key !== "assumption_source"));
    assert.ok(plan.more.some(group => keys(group.fields).includes("record.notes")));
  }
});

test("ownership, renewal, exchange rate and account totals reflect input choices", () => {
  const has = (subtype, details, key) => allKeys(recordEntry({
    ...assets.find(r => r.subtype === subtype), details,
  }, "Actual")).includes(key);
  assert.ok(!has("Owner occupied", {}, "ownership_pct"));
  assert.ok(has("Owner occupied", {ownership_basis: "Whole asset"}, "ownership_pct"));
  assert.ok(has("Owner occupied", {ownership_pct: 0}, "ownership_pct"));
  assert.ok(!has("Term deposit", {maturity_action: "Pay to bank"}, "renewal_rate"));
  assert.ok(has("Term deposit", {maturity_action: "Renew principal"}, "renewal_rate"));
  assert.ok(has("Term deposit", {renewal_rate: 0}, "renewal_rate"));
  assert.ok(has("Shares", {currency: "USD"}, "fx_date"));
  assert.ok(!has("Investment account", {valuation_method: "Holdings total"}, "record.amount"));
});

test("summary distinguishes unknowns from zero and calculates entered amounts", () => {
  const cash = {kind: "Cash", subtype: "Savings account", amount: 500, details: {available_balance: 300}};
  assert.equal(entryValue(cash), "Available cash pending");
  assert.equal(entryValue({...cash, reserved: 0}), "Available after reserve · AUD 300.00");
  assert.equal(entryValue({...cash, reserved: "100"}), "Available after reserve · AUD 200.00");
  assert.equal(entryValue({kind: "Investments", units: "2.5", price: "120"}), "Holding value · AUD 300.00");
  assert.equal(entryValue({kind: "Property", amount: 1200, details: {ownership_basis: "Whole asset",
    ownership_pct: 25}}), "Client’s portion · AUD 300.00");
});

test("all assets inherit from their pinned source, including changes to repeating fields", () => {
  const parent = {id: "source", version: 1, name: "Current", records};
  const plan = {kind: "Plan", copied_from: parent.id, copied_version: 1, records};
  const entries = assetInheritance(plan, parent);
  assert.equal(entries.size, assets.length);
  for (const asset of assets) assert.equal(entries.get(asset.id).status, "Inherited");
  const holding = cost => ({kind: "Investments", subtype: "Shares", details: {cost_lots: [{cost}]}});
  assert.deepEqual(assetChanges(holding(10), holding("10.00")), []);
  assert.deepEqual(keys(assetChanges(holding(10), holding("11.00"))), ["cost_lots"]);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { archivedAssetSource, assetChanges, assetDifference, assetInheritance, bankTerms } from "../src/features/files/assetInheritance.js";
import { recordSections } from "../src/features/files/recordFields.js";
import { route, routeHash } from "../src/app/routes.js";

const cash = {
  id: "bank/a~b", kind: "Cash", subtype: "Transaction account",
  name: "Everyday", amount: "14500.00", reserved: "0", rate: "1.5",
  details: { currency: "AUD", assumption_source: "Statement" },
};
const actual = {id: "base", name: "Current", version: 1, kind: "Actual", records: [cash]};
const plan = {
  id: "plan", kind: "Plan", name: "Travel", version: 3, copied_from: actual.id,
  copied_version: 1, records: [cash], as_of: "2026-12-10",
};

test("inheritance is scoped to copied assets, with stable IDs across renames", () => {
  const saved = {...plan, records: [
    {...cash, name: "New name"},
    {...cash, id: "extra", subtype: "Savings account"},
    {...cash, id: "offset", subtype: "Mortgage offset"},
  ]};
  const inherited = assetInheritance(saved, actual);
  assert.equal(inherited.size, 1);
  assert.equal(inherited.get(cash.id).status, "Overridden");
  assert.equal(assetInheritance({...saved, kind: "Actual"}, actual).size, 0);
  assert.equal(assetInheritance({...saved, copied_from: null}, actual).size, 0);
  assert.equal(assetInheritance(plan, actual).get(cash.id).reason, "");
});

test("balance comparisons preserve zero, pending amounts, currency and non-balance changes", () => {
  assert.equal(assetChanges(cash, {...cash, amount: 14500, reserved: 0}).length, 0);
  assert.deepEqual(assetChanges(cash, {...cash, rate: "2", reserved: ""}).map(s => s.key),
    ["record.reserved", "record.rate"]);
  assert.equal(assetDifference(cash, {...cash, amount: 0}), "-$14,500.00");
  assert.equal(assetDifference(cash, {...cash, amount: "14500.05"}), "+$0.05");
  assert.equal(assetDifference(cash, {...cash, amount: null}), "—");
  assert.equal(assetDifference(cash, {...cash, details: {currency: "NZD"}}), "—");
  assert.deepEqual(bankTerms(cash, {...cash, rate: "2", reserved: "0.00", details: {available_balance: 0}}),
    ["Rate 1.5% → 2%", "Available — → $0.00"]);
});

test("a variation inherits its immediate parent without treating the parent's reason as its own", () => {
  const updated = {...cash, amount: 16500, details: {...cash.details, assumption_source: "Bonus"}};
  const parent = {...plan, records: [updated]};
  const child = {...plan, id: "child", copied_from: parent.id, copied_version: 3, records: [updated]};
  const inherited = assetInheritance(child, parent).get(cash.id);
  assert.equal(inherited.origin, "Travel v3");
  assert.equal(inherited.status, "Inherited");
  assert.equal(inherited.reason, "");
  assert.equal(assetInheritance(parent, actual).get(cash.id).reason, "Bonus");
  assert.equal(assetInheritance(child, actual).get(cash.id).source, undefined);
});

test("archived source is reconstructed from the saved branch, independently of a Compare draft", () => {
  const saved = {...plan, records: [
    {...cash, amount: 16500, details: {...cash.details, assumption_source: "Bonus"}},
    {...cash, id: "extra"},
  ]};
  const info = {source: {id: "base", name: "Current", version: 1}, overrides: [
    {key: "records/bank~1a~0b/amount", before: cash.amount},
    {key: "records/bank~1a~0b/details/assumption_source", before: "Statement"},
    {key: "records/extra", before: null},
  ]};
  const archived = archivedAssetSource(saved, info);
  assert.deepEqual(archived.records, [cash]);
  const draft = {...saved, records: [{...saved.records[0], rate: 3}, saved.records[1]]};
  const accounts = assetInheritance(draft, archived);
  assert.equal(accounts.size, 1);
  assert.equal(accounts.get(cash.id).source.rate, "1.5");
  assert.equal(saved.records[0].details.assumption_source, "Bonus");
  assert.equal(saved.records[0].amount, 16500);
  assert.equal(archivedAssetSource({...saved, copied_version: 2}, info), null);
});

test("unversioned plans never substitute the latest Actual", () => {
  const legacy = {...plan, copied_version: null};
  const item = assetInheritance(legacy, actual).get(cash.id);
  assert.equal(item.status, "Source version unavailable");
  assert.equal(item.source, undefined);
});

test("only a local opening movement blocks restoring its account", () => {
  const event = {id: "posted", date: plan.as_of, target_id: cash.id};
  const file = {...plan, events: [event]};
  assert.equal(assetInheritance(file, actual).get(cash.id).posted, true);
  assert.equal(assetInheritance(file, {...actual, events: [event]}).get(cash.id).posted, false);
  assert.equal(assetInheritance({...file, as_of: "2026-12-09"}, actual).get(cash.id).posted, false);
});

test("both bank types have one bank, reserve, balance, rate and available balance control", () => {
  for (const subtype of ["Savings account", "Transaction account"]) {
    const sections = recordSections({...cash, subtype}, "Actual", true);
    const keys = sections.flatMap(s => s.fields.map(f => f.key));
    for (const key of ["product_reference", "record.reserved", "record.amount", "record.rate", "available_balance"]) {
      assert.equal(keys.filter(k => k === key).length, 1);
      assert.ok(sections[0].fields.some(f => f.key === key));
    }
  }
});

test("account type and case survive navigation together, without changing Compare file IDs", () => {
  const previous = globalThis.location;
  try {
    const rightId = "bank-accounts?type=Savings+account";
    globalThis.location = {hash: "#" + routeHash("file", "c", "p", rightId, "a b")};
    assert.equal(route().caseId, "a b");
    assert.equal(route().rightId, rightId);
    globalThis.location.hash = "#" + routeHash("compare", "c", "left", "right", "a b");
    assert.equal(route().rightId, "right");
    assert.equal(route().caseId, "a b");
  } finally { globalThis.location = previous; }
});

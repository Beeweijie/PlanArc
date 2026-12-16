import {test} from "node:test";
import assert from "node:assert/strict";
import {caseComparison} from "../src/features/clients/caseComparisonRows.js";

const actual = {kind:"Actual", id:"base", records:[], as_of:"2026-12-10"};
const plan = (id, retirement, parent="base") => ({
  ...actual, kind:"Plan", id, copied_from:parent, planning:{retirement},
});
const goal = (amount, year=1) => ({name:"Travel", start_year:year, duration:5, annual_amount:amount});
const settings = {retirement_age:65, annual_target:40500};

test("a case without plans has no comparison and a single plan has no differences", () => {
  assert.deepEqual(caseComparison([actual]), {plans:[], rows:[]});
  const {rows} = caseComparison([plan("option",settings)]);
  assert.equal(rows.some(r => r.different),false);
  assert.equal(rows.find(r => r.label==="Base annual budget").values[0],"$40,500");
});

test("case comparison preserves plan branches and identifies only saved input differences", () => {
  const files = [actual, plan("request",{...settings, goals:[goal("10000")]}),
    plan("lower",{...settings, goals:[goal(6000)]}),
    plan("draw",{...settings, annual_target:"40500.00", annual_super_draw:"30000", goals:[goal(10000)]},"request")];
  const {plans, rows} = caseComparison(files);
  assert.deepEqual(plans.map(p=>p.id),["lower","request","draw"]);
  const diff = rows.filter(r=>r.different);
  assert.deepEqual(diff.map(r=>r.label),["Travel","Annual Super withdrawal"]);
  assert.deepEqual(diff[0].values,["$6,000","$10,000","$10,000"]);
  assert.deepEqual(diff[1].values,["As needed","As needed","$30,000"]);
});

test("zero is distinct from missing data and an automatic withdrawal", () => {
  const {rows} = caseComparison([plan("blank",{}),plan("zero",{annual_target:0,annual_super_draw:"0"})]);
  assert.deepEqual(rows.filter(r=>r.different).map(r=>r.values),[["$0","Not set"],["$0","As needed"]]);
});

test("same-named spending goals in different retirement years stay separate", () => {
  const {rows} = caseComparison([plan("late",{goals:[goal(5000,6)]}),
    plan("early",{goals:[goal(1000),goal(2000)]})]);
  const travel = rows.filter(r=>r.label==="Travel");
  assert.equal(travel.length,2);
  assert.deepEqual(travel[0].values,["$1,000 + $2,000","—"]);
  assert.deepEqual(travel[1].values,["—","$5,000"]);
  assert.notEqual(travel[0].hint,travel[1].hint);
});

test("loan and investment cases surface different monthly inputs", () => {
  const {rows} = caseComparison([{...plan("first",{}), mortgage:100, invest:0},
    {...plan("second",{}), mortgage:0, invest:100}]);
  assert.deepEqual(rows.filter(r=>r.different).map(r=>r.values),[["$0","$100"],["$100","$0"]]);
});

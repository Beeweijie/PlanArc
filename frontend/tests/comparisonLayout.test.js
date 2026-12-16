import test from "node:test";
import assert from "node:assert/strict";
import {arrange, comparison, delta, ids, validLayout} from "../src/features/compare/comparisonModel.js";
import {chartProjection} from "../src/features/planning/chartProjection.js";

test("Zero inflation is a preview and switching back restores the saved rate",()=>{
  const file={planning:{retirement:{inflation_pct:2.5,net_return_pct:4,annual_target:40500}}};
  const preview=chartProjection(file,"none");
  assert.deepEqual(preview.planning.retirement,{inflation_pct:0,net_return_pct:4,annual_target:40500});
  for(const mode of ["base","future"]){
    assert.equal(chartProjection(file,mode).planning.retirement.inflation_pct,2.5);
  }
  assert.equal(chartProjection(null,"none"),null);
});

function fixture() {
  const file = {kind:"Plan", as_of:"2026-12-10", years:1, mortgage:0, invest:0,
    records:[{kind:"Cash",id:"bank",name:"Cash",amount:1000}], events:[], planning:{}};
  const end = {date:"2027-12-10", worth:1000, cash:1000, debt:0, super:0};
  const result = {position:{cash_flow_ready:true, surplus:1200, assets:1000, worth:1000},
    ending_position:end, unallocated:1200, trend:[{...end}], planning:{}};
  return [[file,structuredClone(file)],[result,structuredClone(result)]];
}

test("Equal remaining cash does not hide different allocations",()=>{
  const [files,results]=fixture();
  files[0].mortgage=1000;
  files[1].invest=1000;
  results.forEach(r=>{r.unallocated=200});
  const layout=arrange(comparison(files,results));
  assert.deepEqual(layout.open,["loan","invest"]);
  assert.ok(layout.visible.includes("cash"));
  assert.ok(!layout.visible.includes("gap"));
  assert.ok(validLayout(layout));
  assert.ok(!validLayout({...layout,order:ids.slice(1)}));
  assert.ok(!validLayout({...layout,visible:["cash","cash"]}));
});

test("Compare intermediate dates even when the final debt is identical",()=>{
  const [files,results]=fixture();
  results.forEach((r,i)=>r.trend.unshift({date:"2027-05-10",debt:400+i}));
  const layout=arrange(comparison(files,results));
  assert.deepEqual(layout.open,["forecast","loan"]);
  assert.equal(layout.measure,"Outstanding debt");
});

test("A renamed record or new ID alone does not trigger a changed section",()=>{
  const [files,results]=fixture();
  Object.assign(files[1].records[0],{name:"Savings",id:"new"});
  const model=comparison(files,results);
  assert.deepEqual(arrange(model).visible,[]);
  assert.equal(model.statuses.tax,"Pending");
  assert.equal(model.statuses.bank,"Unchanged");
});

test("A later Actual within the forecast period prompts a review, without a second forecast",()=>{
  const [files,results]=fixture();
  Object.assign(files[1],{kind:"Actual",as_of:"2027-04-01"});
  const model=comparison(files,results);
  assert.equal(model.aligned,false);
  assert.equal(model.statuses.forecast,"Plan only");
  assert.deepEqual(arrange(model).visible,["recon","forecast"]);
});

test("Retirement comparisons require a price basis and select the earliest gap",()=>{
  const [files,results]=fixture();
  files[1].as_of="2026-12-11";
  files.forEach(f=>{f.planning.retirement={annual_target:100}});
  results.forEach((r,i)=>{
    r.planning.retirement={rows:[1,2].map(year=>({year,target:100,spending_price_factor:1,
      super_closing_today:0,spending_sources:{super:0},gap:year===2?i*10:0}))};
  });
  assert.equal(comparison(files,results).statuses.gap,"Pending");
  const layout=arrange(comparison(files,results,0));
  assert.deepEqual(layout.visible,["forecast","gap"]);
  assert.equal(layout.year,2);
});

test("Auto arrange opens Super at the first goal when there is no shortfall",()=>{
  const [files,results]=fixture();
  files.forEach((f,i)=>{
    f.records.push({kind:"Super",id:"fund",name:"Fund",amount:1000});
    f.planning.retirement={annual_target:100};
    results[i].planning.retirement={rows:[1,2].map(year=>({
      year,spending_price_factor:1,target:100,super_closing_today:500,spending_sources:{super:100},
      draws:{fund:i?110:100},goals_today:year===2?25:0,gap:0
    }))};
  });
  const layout=arrange(comparison(files,results,0));
  assert.ok(layout.visible.includes("super"));
  assert.equal(layout.year,2);
});

test("Right minus left reverses on swap and missing values never become zero",()=>{
  assert.equal(delta([2,3]),"+$1");
  assert.equal(delta([3,2]),"-$1");
  assert.equal(delta([null,3]),"—");
});

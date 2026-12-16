import { test } from "node:test";
import assert from "node:assert/strict";
import { budgetPeriods, moneyAxis, tickIndices, nearestIndex } from "../src/shared/chartMath.js";
import { annualFigures, parts } from "../src/features/planning/retirementSeries.js";
import { retirementEvents } from "../src/features/planning/retirementEvents.js";
import { comparisonBasis } from "../src/features/planning/priceBasis.js";
import { linePath } from "../src/shared/linePath.js";

test("five years of extra spending stop in year six",()=>{
  const base=Array.from({length:27},()=>({budget:40500}));
  for (const amount of [6000,10000]) {
    const plan=base.map((v,i)=>({budget:v.budget+(i<5 ? amount : 0)}));
    assert.deepEqual(budgetPeriods([base,plan],27),[
      {start:1,end:5,amounts:[4050000,(40500+amount)*100]},
      {start:6,end:27,amounts:[4050000,4050000]},
    ]);
  }
});

test("periods split for either file and distinguish missing years from zero",()=>{
  const series = [[0,0,0,200],[50,50,0]].map(list=>list.map(budget=>({budget})));
  assert.deepEqual(budgetPeriods(series,4),[
    {start:1,end:2,amounts:[0,5000]},
    {start:3,end:3,amounts:[0,0]},
    {start:4,end:4,amounts:[20000,null]},
  ]);
});

const report={has_super_funding:true,opening_super_today:"42000"};
const year={year:1,spending_price_factor:1.25,target:"62500",gap:2500,base_budget_today:40000,goals_today:8000,
  one_off_today:2000,super_closing_today:"20000",spending_sources:{government:10000,other_income:5000,super:25000,other_funds:20000},
  draws:{super:30000}};

test("annual spending uses the funded portion of withdrawals and accounts for shortfall",()=>{
  for(const future of [true,false]){
    const entry=annualFigures(report,year,1.1,future);
    const rounded=n=>Math.round(n*100)/100;
    assert.equal(rounded(entry.budget),future ? 62500 : 55000);
    assert.equal(rounded(entry.super),future ? 25000 : 22000);
    assert.equal(rounded(entry.opening),future ? 52500 : 46200);
    assert.equal(rounded(entry.balance),future ? 25000 : 22000);
    assert.equal(rounded(parts.reduce((sum,[k])=>sum+entry[k],0)),rounded(entry.budget));
    assert.equal(rounded(entry.base+entry.goals+entry.once),rounded(entry.budget));
  }
  assert.equal(annualFigures({has_super_funding:false},year,1,false).balance,null);
});

test("withdrawals include all Super accounts but exclude non-Super draws and unspent cash from spending",()=>{
  const records=[{id:"a",kind:"Super"},{id:"b",kind:"Super"},{id:"etf",kind:"Investment"}];
  const row={...year,draws:{a:"12000",b:18000,etf:4000},cash_carried:"8500",
    spending_sources:{...year.spending_sources,super:21500}};
  for(const future of [true,false]){
    const {draw,super:spent,carried}=annualFigures(report,row,1,future,records);
    assert.deepEqual([draw,spent,carried],future?[30000,21500,8500]:[24000,17200,6800]);
  }
  assert.equal(annualFigures(report,{...row,draws:{}},1,true,records).draw,0);
  assert.equal(annualFigures(report,{...row,draws:null},1,true,records).draw,null);
  assert.equal(annualFigures(report,row,1,true,[]).draw,null);
});

test("year shortcuts merge shared events and mark crossings only for comparable balances",()=>{
  const retirement={goals:[{name:"Car purchase",annual_amount:28000,start_year:2,duration:1}],
    income_sources:[{kind:"Government payment",name:"Age Pension",from_year:3,annual_net:19000}]};
  const files=[0,1].map(()=>({planning:{retirement}}));
  const series=[[11,10,8,5,0],[15,10,7,0,0]].map(balances=>balances.map((balance,i)=>({
    balance,real:1.25,government:i>=2?19000:0,row:{year:i+1}
  })));
  const events=retirementEvents(files,series,true);
  assert.deepEqual(events.map(e=>[e.year,e.label]),[
    [2,"Car purchase"],[3,"Pension starts"],[3,"Balances cross"],
    [4,"Right · Super ends"],[5,"Left · Super ends"],[5,"Final year"]
  ]);
  assert.equal(events[0].amount,35000);
  assert.ok(!retirementEvents(files,series,false).some(e=>e.kind==="cross"));
  series[0][1].balance=null;
  assert.ok(!retirementEvents(files,series,true).some(e=>e.kind==="cross"));
});

test("different price dates require an assumption for real comparisons",()=>{
  const files=[{as_of:"2026-12-10"},{as_of:"2027-12-10"}];
  assert.equal(comparisonBasis(files,""),null);
  assert.equal(comparisonBasis(files,"-100"),null);
  const basis=comparisonBasis(files,"2.5");
  assert.equal(basis.date,"2027-12-10");
  assert.equal(basis.factors[1],1);
  assert.ok(Math.abs(basis.factors[0]-1.025)<.0001);
});

test("axes handle empty, flat, negative and closely spaced financial values",()=>{
  assert.equal(moneyAxis([null,undefined]),null);
  for(const points of [[0],[8000],[-9200,-8100],[-1,0,3],[1000500,1000525],[.5,.51]]){
    const a=moneyAxis(points);
    assert.ok(a.low<a.high && a.low<=Math.min(...points) && a.high>=Math.max(...points));
    assert.equal(new Set(a.ticks.map(a.label)).size,a.ticks.length);
    const b=moneyAxis(points,{zero:true});
    assert.ok(b.low<=0 && b.high>=0);
  }
});

test("year labels are ordered, unique and include both endpoints",()=>{
  for(const n of [1,2,3,5,27,60,100]){
    for(const w of [160,280,415,1000]){
      const ticks=tickIndices(n,w,63);
      assert.equal(ticks[0],0);
      assert.equal(ticks.at(-1),n-1);
      assert.ok(ticks.every((v,i)=>i===0 || v>ticks[i-1]));
    }
  }
});

test("sparse records do not connect across missing observations",()=>{
  assert.equal(nearestIndex([2,15,130],92),2);
  const path = linePath([{date:1,v:100},{date:2,v:null},{date:3,v:200}],"v",Number,Number);
  assert.equal(path.includes("L"),false);
  assert.equal(path.match(/M/g).length,2);
});

import test from "node:test";
import assert from "node:assert/strict";
import {decisionYears, budgetAtYear} from "../src/features/clients/decisionYears.js";
import {inputs} from "../src/features/compare/comparisonModel.js";
import {savedChartMode, chartProjection, previewOnly} from "../src/features/planning/chartProjection.js";
import {destination, sampleClient, samples, sampleLink} from "../src/app/tourSteps.js";
import {routeHash} from "../src/app/routes.js";

test("Each sample links to five distinct, case-scoped steps in the same fictional workspace",()=>{
  for(const story of ["travel","car"]){
    const links=samples[story].steps.map((step,i)=>{
      const target=destination(story,i);
      assert.equal(target[1],sampleClient);
      assert.equal(target[4],story);
      assert.equal(sampleLink(story,i),"/?tour="+story+"#"+routeHash(...target));
      return step.slice(2).join("/");
    });
    assert.equal(new Set(links).size,5);
    assert.equal(links.at(-1),"decisions");
  }
});

const file = extra => ({
  records:[{id:"s",name:"Super"}, {id:"e",name:"ETF"}],
  events:[], planning:{retirement:{annual_target:"40500",inflation_pct:"2.50",...extra}}
});
const report = {rows:Array.from({length:27},(_,i)=>({
  year:i+1, target:i===1?"70200":"48600",spending_price_factor:"1.2"
}))};

test("A decision starts on the saved projection and is unavailable during a different preview",()=>{
  const f=file({});
  assert.equal(savedChartMode,"base");
  assert.equal(chartProjection(f,savedChartMode),f);
  assert.equal(previewOnly([f],savedChartMode),false);
  assert.equal(previewOnly([file({inflation_pct:0}),f],"none"),true);
  assert.equal(previewOnly([file({inflation_pct:null})],"none"),true);
  assert.equal(previewOnly([file({inflation_pct:0})],"none"),false);
  assert.equal(previewOnly([f],"future"),false);
});

test("A one-off car goal survives both selection orders and a shorter projection",()=>{
  const car=file({goals:[{start_year:2,duration:1}]});
  assert.deepEqual(decisionYears([car,file({})],[report,report]),[1,2,3]);
  assert.deepEqual(decisionYears([file({}),car],[null,report]),[1,2,3]);
  assert.equal(budgetAtYear(report,2),58500);
  assert.equal(budgetAtYear(report,3),40500);
  assert.equal(budgetAtYear(report,28),null);
  assert.equal(budgetAtYear({rows:[{target:0,spending_price_factor:1}]},1),0);
  assert.equal(budgetAtYear({rows:[{target:0,spending_price_factor:0}]},1),null);
});

test("Summary year boundaries include overlaps, one-offs and the return to base spending",()=>{
  const a=file({one_off:500,goals:[{start_year:1,duration:5},{start_year:25,duration:3}]});
  const b=file({goals:[{start_year:3,duration:2},{start_year:99,duration:1}]});
  assert.deepEqual(decisionYears([a,b],[report,report]),[1,2,3,4,5,6,25,27]);
  assert.deepEqual(decisionYears([a],[null]),[]);
});

const changes=(x,y)=>inputs([file(x),file(y)]).filter(r=>r.changed);
test("Input differences expose one-off expenses including missing vs zero",()=>{
  assert.deepEqual(changes({one_off:0},{one_off:"18000"})[0].values,["$0","$18,000"]);
  assert.deepEqual(changes({},{one_off:0})[0].values,["Not set","$0"]);
  assert.equal(changes({one_off:"500.00"},{one_off:500}).length,0);
});
test("Funding priority, access date, overrides and minimums can change independently",()=>{
  const a={record_id:"s"},b={record_id:"e"};
  const diff=(accounts)=>changes({funding_accounts:[a,b]},{funding_accounts:accounts})[0];
  assert.deepEqual(diff([b,a]).values,["Super → ETF","ETF → Super"]);
  assert.match(diff([{...a,access_date:"2036-12-10"},b]).values[1],/10 Dec 2036/);
  assert.match(diff([{...a,at_retirement:0},b]).values[1],/opening \$0/);
  assert.match(diff([{...a,minimum_draw_pct:4},b]).values[1],/4%/);
});
test("Retirement income changes reflect net amounts, dates and indexation",()=>{
  const line={kind:"Government payment",name:"Pension",annual_net:19000,from_year:3,indexed:true};
  const diff=extra=>changes({income_sources:[line]},{income_sources:[{...line,...extra}]});
  assert.equal(diff({annual_net:"19000.00"}).length,0);
  assert.match(diff({annual_net:15000})[0].values[1],/15,000/);
  assert.match(diff({indexed:false})[0].values[1],/fixed/);
  assert.match(diff({to_year:9})[0].values[1],/3–9/);
});

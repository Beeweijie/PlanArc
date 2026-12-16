import test from "node:test";
import assert from "node:assert/strict";
import {recentChanges,reviewItems,reviewSources,datedChanges} from "../src/features/files/actualReview.js";

test("a meeting amount and its source appear as one versioned change",()=>{
  const rows=recentChanges([{version:2,changes:[
    {key:"records/a~1b~0c/source",current:"Meeting · Retirement review",label:"Records · Savings · Source"},
    {key:"records/a~1b~0c/amount",before:"18000",current:"20000",label:"Records · Savings · Amount"}
  ]}]);
  assert.deepEqual(rows,[{key:"records/a~1b~0c/amount",label:"Savings",version:2,recordId:"a/b~c",
    before:"18000",current:"20000",source:"Meeting · Retirement review"}]);
});

test("history keeps the newest changes and never carries a meeting source into later edits",()=>{
  const row={key:"records/account/amount",label:"Records · Account · Amount",before:100,current:50};
  assert.deepEqual(recentChanges([{version:1,changes:[]}]),[]);
  const rows=recentChanges([{version:4,changes:[row]},{version:3,changes:[row]},
    {version:2,changes:[row,{key:"records/account/source",current:"Meeting · Earlier"}]}],2);
  assert.deepEqual(rows.map(r=>[r.version,r.source]),[[4,""],[3,""]]);
});

test("review flags missing amounts and rates, skips empty categories and confirmed zeroes",()=>{
  const cash={kind:"Cash",subtype:"Savings account"};
  const items=reviewItems([
    {label:"Term deposits",members:[],confirmedEmpty:true},
    {label:"Other assets",members:[]},
    {label:"Cash",missing:1,members:[
      {...cash,name:"Unknown rate",id:"a",rate:null},
      {...cash,name:"Interest free",id:"b",rate:0},
      {...cash,name:"Missing balance",id:"c",rate:null},
    ]},
  ],{a:0,b:0,c:null});
  assert.deepEqual(items.map(i=>[i.label,i.action]),[
    ["Missing balance","Check amount"],["Unknown rate","Check interest rate"]
  ]);
});

test("super staleness uses the snapshot date, not today's date",()=>{
  const superGroup={members:["2025-12-09","2025-12-10","2026-12-09"].map(as_of=>({name:as_of,as_of,kind:"Super"}))};
  assert.deepEqual(reviewItems([superGroup],{},"2026-12-10").map(i=>i.label),["2025-12-09"]);
  assert.deepEqual(reviewItems([superGroup],{},"2025-12-10"),[]);
});

test("compare to the latest earlier Actual in this case and check only relevant client transcripts",()=>{
  const file={id:"now",kind:"Actual",as_of:"2026-12-10"};
  const meeting={id:"review",day:"2026-12-10",transcript:[{role:"Client"}]};
  const previous={...file,id:"prior",as_of:"2026-06-01"};
  const client={
    cases:[{file_ids:["now","prior","early","same","plan"],meeting_ids:["review","old","adviser"]}],
    plans:[previous,file,{...file,id:"same"},{...previous,id:"early",as_of:"2026-05-01"},
      {...previous,id:"other",as_of:"2026-12-08"},{...previous,id:"plan",as_of:"2026-12-09",kind:"Plan"}],
    meetings:[meeting,{...meeting,id:"old",day:"2026-12-09"},{...meeting,id:"outside",day:"2026-12-13"},
      {...meeting,id:"adviser",day:"2026-12-12",transcript:[{role:"Adviser"}]}],
  };
  assert.deepEqual(reviewSources(client,file),{previous,meeting});
  assert.deepEqual(reviewSources(client,{...file,id:"unassigned"}),{previous:client.plans[4],meeting:client.meetings[2]});
  assert.equal(reviewSources({...client,meetings:[client.meetings[1]]},file).meeting,undefined);
});

test("dated comparison uses comparable monthly amounts and ignores unavailable or unchanged values",()=>{
  const data=(cash,income,loan,expense)=>[
    {key:"Cash",value:cash},{key:"Income",label:"Income",monthly:true,value:income},
    {key:"Loan",value:loan},{key:"Expense",value:expense},
  ];
  assert.deepEqual(datedChanges(data(0.1+0.2,0,500,undefined),data(0.3,300,null,100)),[
    {key:"Income",label:"Income / month",before:0,current:300},
  ]);
});

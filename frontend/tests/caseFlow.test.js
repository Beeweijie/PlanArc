import {test} from "node:test";
import assert from "node:assert/strict";
import {caseOrigin, route, routeHash} from "../src/app/routes.js";
import {nextCaseStep} from "../src/features/clients/cases.js";
import {matchesDecision, previousPair, rememberPair} from "../src/features/files/fileSelection.js";

function parse(hash) {
  const previous = globalThis.location;
  try {
    globalThis.location = {hash:"#"+hash};
    return route();
  } finally {
    if (previous === undefined) delete globalThis.location;
    else globalThis.location = previous;
  }
}

test("Decisions requires a case and a comparison can start with an empty left side", () => {
  assert.equal(parse("decisions/client").page, "cases");
  const decisions = parse(routeHash("decisions","client","","","c"));
  assert.equal(decisions.page, "decisions");
  assert.equal(decisions.caseId, "c");
  const compare = parse(routeHash("compare","client","","plan","c","decisions"));
  assert.deepEqual([compare.fileId,compare.rightId,compare.from], ["","plan","decisions"]);
});

test("file tabs, plan creation and comparison retain the meeting only in the same case", () => {
  const meeting = parse("meetings/client/m/plans?case=c");
  const origin = caseOrigin(meeting,"file","c","");
  assert.equal(origin, "meeting:m");
  const directory = parse(routeHash("file","client","","","c",origin));
  assert.equal(caseOrigin(directory,"file","c","a"),origin);
  const actual = parse(routeHash("file","client","a","records?type=cash","c",origin));
  assert.equal(actual.rightId,"records?type=cash");
  assert.equal(caseOrigin(actual,"file","c","p"),origin);
  assert.equal(caseOrigin(actual,"compare","c","a"),origin);
  assert.equal(caseOrigin(actual,"file","other","a"),"");
  assert.equal(caseOrigin(actual,"file","","a"),"");
  assert.equal(caseOrigin(actual,"decisions","c"),"");
  assert.equal(caseOrigin(parse("file/client/a?case=c"),"compare","c","a"),"file:a");
  assert.equal(caseOrigin(parse("overview/client?case=c"),"file","c","a"),"overview");
  assert.equal(caseOrigin(parse("overview/client"),"file","c","a"),"client");
  assert.equal(caseOrigin(parse("decisions/client?case=c"),"compare","c","a"),"decisions");
});

test("remembered sides are ordered, scoped to the client and case, and validated on resume", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis,"sessionStorage");
  const values = new Map();
  const files = [{id:"a"},{id:"p"},{id:"v"}];
  try {
    Object.defineProperty(globalThis,"sessionStorage",{configurable:true,value:{
      getItem:key => values.get(key) ?? null, setItem:(key,value) => values.set(key,value),
    }});
    rememberPair("client","c",["p","a"]);
    rememberPair("client","other",["p","v"]);
    rememberPair("client","",["a","p"]);
    rememberPair("client","c",["p","p"]);
    rememberPair("client","c",["","p"]);
    assert.deepEqual(previousPair("client","c",files),["p","a"]);
    assert.deepEqual(previousPair("client","other",files),["p","v"]);
    assert.deepEqual(previousPair("client","",files),["a","p"]);
    assert.equal(previousPair("someone","c",files),null);
    assert.equal(previousPair("client","c",files.slice(1)),null);
    for (const key of values.keys()) values.set(key,"{bad data");
    assert.equal(previousPair("client","c",files),null);
  } finally {
    if (previous) Object.defineProperty(globalThis,"sessionStorage",previous);
    else delete globalThis.sessionStorage;
  }
});

test("suggested actions follow available records and decisions without completing a case automatically", () => {
  const actual = {records:[{}]};
  const next = options => nextCaseStep({plans:0,...options})[1];
  assert.equal(next({}),"New meeting");
  assert.equal(next({hasMeeting:true}),"Add Actual");
  assert.equal(next({actual:{records:[]}}),"Add financial records");
  assert.equal(next({actual}),"Create plan");
  assert.equal(next({plans:1}),"Add Actual");
  assert.equal(next({plans:1,actual}),"Compare files");
  assert.equal(next({plans:2,compared:true}),"Review comparison");
  assert.equal(next({plans:1,actual,status:"Awaiting decision"}),"Review comparison");
  assert.equal(next({decided:true,remaining:2}),"Review follow-ups");
  assert.equal(next({decided:true,remaining:0}),"Review case completion");
  assert.equal(next({status:"Completed"}),"Review decisions");
});

test("decision feedback requires both saved versions and the original price assumption", () => {
  const plan = {kind:"Plan",id:"p",version:3};
  const actual = {kind:"Actual",id:"a",version:1};
  const choice = {plan,compared_file:actual,comparison_inflation_pct:2};
  assert.ok(matchesDecision(choice,plan,actual,"2.00"));
  assert.equal(matchesDecision(choice,plan,actual,""),false);
  assert.equal(matchesDecision(choice,{...plan,version:4},actual,"2"),false);
  assert.equal(matchesDecision(choice,plan,{...actual,version:2},"2"),false);
  const kept = {kept_current:true,plan:{...plan,id:"keep",copied_from:"a",copied_version:1},compared_file:plan};
  assert.ok(matchesDecision(kept,actual,plan,""));
  assert.equal(matchesDecision(kept,actual,plan,"0"),false);
  assert.equal(matchesDecision(kept,{...actual,version:2},plan,""),false);
});

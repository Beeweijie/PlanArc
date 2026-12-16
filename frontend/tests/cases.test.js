import { test } from "node:test";
import assert from "node:assert/strict";
import { caseClient, caseItems, caseGroups, directoryNodes, dependentPlans, itemIds, overviewActivity } from "../src/features/clients/cases.js";
import {needsClientRefresh, route} from "../src/app/routes.js";

const a = {id:"a",file_ids:["shared","plan"],meeting_ids:["plan"]};
const b = {id:"b",file_ids:["shared"],meeting_ids:[]};
const client = {
  cases:[a,b],
  plans:[{id:"shared",kind:"Actual"}, {id:"plan",kind:"Plan"}, {id:"loose",kind:"Plan"}],
  meetings:[{id:"plan",title:"Review",day:"2026-12-14",audio_id:"recording"}, {id:"other",title:"Intro",day:"2026-12-10"}],
  choices:[{plan:{id:"plan"}}],
};

test("case trees preserve shared Actuals, variations and grouped search without borrowing a parent from another case",()=>{
  const sample={...client, cases:[{...a,title:"Travel",file_ids:[...a.file_ids,"variant"]},{...b,title:"Other"}],
    plans:client.plans.map(file=>({...file,name:file.id,records:[],copied_from:file.kind==="Plan"?"shared":null}))
      .concat({id:"variant",name:"Retire later",kind:"Plan",copied_from:"plan",records:[]})};
  const items=caseItems(sample);
  const rows=(active,text)=>caseGroups(sample,items,active,text).map(g=>g.rows.map(r=>[r.item.key,r.depth]));
  const family=[["file:shared",0],["file:plan",1],["file:variant",2]];
  assert.deepEqual(rows(),[[["meeting:plan",0],...family],[["file:shared",0]],[["meeting:other",0],["file:loose",0]]]);
  assert.deepEqual(rows(null,"Retire later"),[family]);
  assert.deepEqual(rows(a),[family]);
  assert.deepEqual(caseGroups(sample,items,a,"",false)[0].rows.map(r=>r.depth),[0,0,0]);
});

test("client library bookmarks open Cases while scoped and individual file URLs still work",()=>{
  const previous=globalThis.location;
  try {
    globalThis.location={hash:"#file/client"};
    assert.equal(route().page,"cases");
    globalThis.location.hash="#file/client?case=a";
    assert.equal(route().caseId,"a");
    assert.equal(route().page,"file");
    globalThis.location.hash="#file/client/id";
    assert.equal(route().fileId,"id");
  } finally { globalThis.location=previous; }
});

test("same-client navigation refreshes case lists, meeting deep links and comparison files", () => {
  const overview={page:"overview",clientId:"client",caseId:"case",fileId:"",rightId:""};
  const list={...overview,page:"meetings"};
  const meeting={...list,fileId:"new-meeting",rightId:"plans"};
  assert.ok(needsClientRefresh(overview,meeting));
  assert.ok(needsClientRefresh(overview,list));
  assert.ok(needsClientRefresh(list,meeting));
  assert.ok(needsClientRefresh(meeting,{...meeting,fileId:"other-meeting"}));
  assert.ok(needsClientRefresh(meeting,{...overview,page:"compare"}));
  assert.ok(needsClientRefresh(list,{...list,caseId:"other-case"}));
});

test("in-page navigation preserves the current editor and comparison pair state", () => {
  const file={page:"file",clientId:"client",caseId:"case",fileId:"actual",rightId:"overview"};
  const compare={...file,page:"compare",rightId:"plan"};
  assert.equal(needsClientRefresh(file,{...file,rightId:"cash"}),false);
  assert.equal(needsClientRefresh(compare,{...compare,fileId:"plan",rightId:"actual"}),false);
  assert.equal(needsClientRefresh(file,{...file,fileId:"plan"}),true);
});

test("a recording is one meeting item, distinct from a file with the same id", () => {
  const items = caseItems(client);
  assert.equal(items.filter(i=>i.type === "Recording").length,1);
  assert.equal(new Set(items.map(i=>i.key)).size,5);
  assert.deepEqual(itemIds(items.filter(i=>!i.owners.length)),{file_ids:["loose"],meeting_ids:["other"]});
  assert.equal(items.find(i=>i.id==="shared").owners.length,2);
});

test("only the selected case's meetings, files and decisions are shown", () => {
  assert.equal(caseClient(client,a).choices.length,1);
  assert.equal(caseClient(client,a).meetings.length,1);
  const scoped = caseClient(client,b);
  assert.deepEqual(scoped.plans,[client.plans[0]]);
  assert.deepEqual(scoped.choices,[]);
  assert.deepEqual(scoped.meetings,[]);
  assert.equal(caseClient(client,null).plans.length,3);
});

test("last meeting skips future dates and follow-ups keep their meeting context", () => {
  const meetings = [
    {day:"2026-12-15", follow_up:"  "},
    {day:"2026-12-01", follow_up:"Ask for statements"},
    {day:"2026-12-14", follow_up:"Confirm budget"},
    {day:"2026-12-14"},
  ];
  const activity = overviewActivity({...client, meetings}, "2026-12-14");
  assert.equal(activity.last, meetings[2]);
  assert.deepEqual(activity.followUps, [meetings[2], meetings[1]]);
  assert.equal(overviewActivity({...client, meetings}, "2026-11-30").last, undefined);
});

test("open cases include those awaiting a decision and preserve creation order", () => {
  const cases = [{...a,status:"Awaiting decision"}, {...b,status:"Completed"}, {...b,id:"c",status:"In progress"}];
  const activity = overviewActivity({...client, cases}, "2026-12-14");
  assert.deepEqual(activity.open,[cases[0],cases[2]]);
  assert.deepEqual(activity.awaiting,[cases[0]]);
});

test("case completion removes only the linked follow-up and keeps the source note", () => {
  const meetings = client.meetings.map(m => ({...m,follow_up:"Check budget"}));
  const cases = [{...a, completed_follow_ups:["plan"]}, b];
  const activity = overviewActivity({...client, meetings, cases}, "2026-12-14");
  assert.deepEqual(activity.followUps,[meetings[1]]);
  assert.equal(activity.last,meetings[0]);
  assert.equal(caseItems({...client,meetings}).find(i=>i.note?.id==="plan").note.follow_up,"Check budget");
});

test("decisions stay accessible when the chosen plan has no case", () => {
  const unassigned = {plan:{id:"loose"}};
  const choices = [...client.choices,unassigned];
  assert.deepEqual(overviewActivity({...client,choices},"2026-12-14").unassignedDecisions,[unassigned]);
  assert.deepEqual(overviewActivity({...client,choices,cases:[]},"2026-12-14").unassignedDecisions,choices);
});

test("including related plans follows only descendants in the original group", () => {
  const sample = {...client,
    cases:[{...a,file_ids:[...a.file_ids,"child","grandchild"]},{...b,file_ids:["shared","other"]}],
    plans:[client.plans[0], ...[["plan","shared"],["child","plan"],["grandchild","child"],
      ["other","shared"],["loose","shared"],["loose-child","loose"]]
      .map(([id,copied_from])=>({id,kind:"Plan",copied_from}))]};
  const items=caseItems(sample);
  const descendants=(id,owner)=>dependentPlans(items,items.find(i=>i.id===id && !i.note),owner).map(i=>i.id);
  assert.deepEqual(descendants("shared",a),["plan","child","grandchild"]);
  assert.deepEqual(descendants("plan",a),["child","grandchild"]);
  assert.deepEqual(descendants("shared",b),["other"]);
  assert.deepEqual(descendants("loose",null),["loose-child"]);
  assert.deepEqual(dependentPlans(items,items.find(i=>i.note),a),[]);
});

test("the same files form a tree inside a case and a flat dated inbox when unassigned", () => {
  const plans=[{id:"base",kind:"Actual",as_of:"2026-12-01",records:[]},
    {id:"first",kind:"Plan",copied_from:"base",as_of:"2026-12-02",records:[]},
    {id:"next",name:"Next",kind:"Plan",copied_from:"first",as_of:"2026-12-03",records:[]}];
  const sample={plans,meetings:[{id:"meeting",title:"Review",day:"2026-12-02"}],cases:[]};
  const inbox=caseGroups(sample,caseItems(sample))[0];
  assert.deepEqual(inbox.rows.map(row=>row.depth),[0,0,0,0]);
  assert.deepEqual(inbox.rows.map(row=>row.item.id),["next","meeting","first","base"]);
  assert.deepEqual(caseGroups(sample,caseItems(sample),null,"next")[0].rows.map(r=>r.item.id),["next"]);
  sample.cases=[{...a,file_ids:plans.map(p=>p.id)}];
  const branch=directoryNodes(caseGroups(sample,caseItems(sample))[0].rows);
  assert.equal(branch.length,1);
  assert.equal(branch[0].children[0].children[0].row.file.id,"next");
});

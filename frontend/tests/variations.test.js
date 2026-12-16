import test from "node:test";
import assert from "node:assert/strict";
import { comparisonPair, fileTree, libraryFiles } from "../src/features/files/fileSelection.js";

const actual = {id:"a", kind:"Actual", as_of:"2026-12-14"};
const first = {...actual, id:"p1", kind:"Plan", copied_from:"a"};
const second = {...first, id:"p2", copied_from:"p1"};

test("tree groups siblings under the source even when a child comes first", () => {
  const sibling = {...first, id:"p3"};
  const files = [second, first, sibling, actual];
  assert.deepEqual(fileTree(files).map(({file,depth}) => [file.id,depth]),
    [["a",0],["p1",1],["p2",2],["p3",1]]);
  assert.equal(files[0], second);
  assert.deepEqual(comparisonPair(files, second), ["p1","p2"]);
  assert.deepEqual(comparisonPair(files, first), ["a","p1"]);
});

test("filtering and malformed legacy references never hide files", () => {
  assert.deepEqual(fileTree([second]), [{file:second, depth:0}]);
  const cycle = [{...first, copied_from:"p2"}, second];
  assert.equal(fileTree(cycle).length, 2);
  assert.deepEqual(comparisonPair([actual,second], second), ["a","p2"]);
});

test("the library keeps same-day Actuals and puts the most recently added one first",()=>{
  const existing = {...actual, id:"prior", as_of:"2026-12-09"};
  const followUp = {...actual, id:"follow-up"};
  const files = [actual, followUp, existing];
  const {snapshots, plans} = libraryFiles(files);
  assert.deepEqual(snapshots,[followUp,actual,existing]);
  assert.deepEqual(plans,[]);
  assert.equal(files[0],actual);
});

test("plan order favours populated files on a shared date without hiding empty or unlinked plans",()=>{
  const active = {...first, records:[{}]};
  const blank = {...first, id:"blank", copied_from:null, records:[]};
  const newer = {...blank, id:"newer", as_of:"2026-12-15"};
  const files = [actual,active,newer,blank];
  const {plans,hasVariations,byId} = libraryFiles(files);
  assert.deepEqual(plans,[newer,active,blank]);
  assert.equal(hasVariations,false);
  assert.equal(byId.get(plans[1].copied_from),actual);
  assert.equal(libraryFiles([...files,{...second,records:[{}]}]).hasVariations,true);
  assert.deepEqual(libraryFiles([]).snapshots,[]);
});

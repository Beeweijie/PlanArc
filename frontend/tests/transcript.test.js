import test from "node:test";
import assert from "node:assert/strict";
import {importTurns} from "../src/features/meetings/transcript.js";

test("speaker labels do not guess who the client is",()=>{
  const lines=importTurns("A: Morning\nB: Hello\nC: Hi\nClient: I want to retire at 65.");
  assert.deepEqual(lines.map(t=>t.role),["Unassigned","Unassigned","Unassigned","Client"]);
  assert.equal(lines[2].speaker,"C");
});
test("read timed subtitles with speaker tags and multiline cues",()=>{
  const [vtt]=importTurns("WEBVTT\n\n00:04.000 --> 00:08.500\n<v Adviser>Are you\nready?</v>");
  assert.deepEqual(vtt,{role:"Adviser",speaker:"Adviser",start:4,end:8.5,text:"Are you ready?"});
  const [srt]=importTurns("1\r\n00:01:05,000 --> 00:01:07,500\r\nB: Yes.");
  assert.equal(srt.start,65);assert.equal(srt.end,67.5);
  assert.throws(()=>importTurns("00:10.000 --> 00:01.000\nInvalid"));
});

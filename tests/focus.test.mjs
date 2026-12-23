import test from "node:test";
import assert from "node:assert/strict";
import { totals, transition } from "../app/focus.ts";
import { emptyDraft, prepare } from "../app/import-model.ts";

const d = emptyDraft();
d.title = "Essay";
d.brief.text = "Write";
d.rubric.text = "Clarity";
d.brief.reviewed = d.rubric.reviewed = true;
const initial = prepare(d, "logic-study", null, false);
const start = {type:"start", id:"one", goal:"Plan"};
const finish = {type:"finish", id:"one", done:"Outlined", next:"Write", confirmed:true};

test("pause survives reload and time carries across sessions", () => {
  const first = transition(initial, start, 1000);
  const paused = structuredClone(transition(first, {type:"pause",id:"one"}, 301000));
  assert.equal(totals(paused.focus, 801000).ms, 300000);
  const resumed = transition(paused, {type:"resume",id:"one"}, 801000);
  const ended = transition(resumed, finish, 1001000);
  assert.deepEqual(totals(ended.focus, 3000000), {ms:500000,pools:0,confirmed:1});
  const second = transition(ended, {...start,id:"two"}, 1100000);
  assert.equal(totals(second.focus, 1499999).pools, 0);
  assert.equal(totals(second.focus, 1500000).pools, 1);
  assert.equal(transition(second,finish,1600000),second);
});

test("edits preserve history, replacement clears it, retries cannot duplicate a finish", () => {
  const first = transition(initial,start,0);
  assert.throws(()=>transition(first,start,1));
  assert.throws(()=>transition(first,{...finish,done:" "},10));
  const result = transition(first,finish,1800000);
  assert.equal(transition(result,finish,1900000),result);
  assert.equal(totals(result.focus,2000000).pools,2);
  assert.equal(prepare(result,result.doorId,result,false).focus.history.length,1);
  assert.equal(prepare(result,result.doorId,result,true).focus,undefined);
});

test("linked sessions advance a checkpoint only on confirmation, once", () => {
  const items = ["Plan","Draft","plan"].map((label,i)=>({id:String(i),label,complete:false}));
  const planned = transition(initial,{type:"plan",action:{type:"add",items}},0);
  assert.equal(planned.plan.length,2);
  const working = transition(planned,{...start,checkpointId:"0"},0);
  const partial = transition(working,{...finish,confirmed:false},10);
  assert.equal(partial.plan[0].complete,false);
  const resumed = transition(partial,{...start,id:"two",checkpointId:"0"},20);
  const result = transition(resumed,{...finish,id:"two"},30);
  assert.equal(result.plan[0].complete,true);
  assert.equal(result.plan[1].complete,false);
  assert.equal(transition(result,{...finish,id:"two"},40),result);
  assert.throws(()=>transition(result,{...start,id:"three",checkpointId:"0"},50));
  assert.deepEqual(prepare(result,result.doorId,result,false).plan,result.plan);
  assert.equal(prepare(result,result.doorId,result,true).plan,undefined);
});

test("manual checks are reversible and independent of session history", async () => {
  const {progress} = await import("../app/checkpoints.ts");
  const item = {id:"a",label:"Review",complete:false};
  const planned = transition(initial,{type:"plan",action:{type:"add",items:[item]}},0);
  const check = complete => ({type:"plan",action:{type:"check",id:"a",complete}});
  const completed = transition(planned,check(true),1);
  assert.equal(progress(completed.plan).percent,100);
  assert.equal(completed.focus,undefined);
  assert.equal(transition(completed,check(true),2),completed);
  const reopened = transition(completed,check(false),3);
  assert.equal(progress(reopened.plan).percent,0);
  assert.equal(transition(reopened,{type:"plan",action:{type:"remove",id:"a"}},4).plan.length,0);
});

test("recap retains checkpoint even without confirmation",()=>{
 const planned=transition(initial,{type:"plan",action:{type:"add",items:[{id:"p",label:"Plan",complete:false}]}},0);
 const ended=transition(transition(planned,{...start,checkpointId:"p"},1),{...finish,confirmed:false},2);
 assert.equal(ended.focus.history[0].checkpointId,"p");
 assert.equal(ended.plan[0].complete,false);
});

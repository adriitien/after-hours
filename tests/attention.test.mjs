import test from "node:test";
import assert from "node:assert/strict";
import {classify,credit,extend,keywords,reminder,report,train} from "../app/attention.ts";
import {totals,transition} from "../app/focus.ts";
import {context} from "../monitor/extension/context.js";

const tab={active:true,url:"https://youtube.com/watch?v=secret",title:"Python priority queue tutorial"};
const terms=keywords("Implement a priority queue");
test("title matching returns no page data",()=>{
  assert.deepEqual(context(tab,terms),{source:"video",match:2});
  assert.equal(classify("video",2,"").label,"research");
  assert.equal(classify("video",0,"").label,"unknown");
});
test("private, inactive, sensitive or navigating tab bypasses title",()=>{
  for(const changes of [{active:false},{incognito:true},{pendingUrl:"https://example.org"},{url:"chrome://settings"},{url:"https://mail.google.com"}]){
    assert.deepEqual(context({...tab,...changes,get title(){throw Error("read title")}},terms),{source:"other",match:0});
  }
});
test("application depends on assignment context",()=>{
  assert.equal(classify("editor",0,"COMP3411").label,"work");
  assert.equal(classify("editor",0,"essay").label,"unknown");
  assert.equal(classify("office",0,"write essay").label,"work");
  assert.equal(classify("away",0,"").label,"idle");
});
const work=classify("study",0,""),research=classify("video",2,""),off=classify("social",0,"");
test("merge, missing coverage, idle and credit",()=>{
  let rows=extend(extend([],5000,work),10000,work);
  assert.equal(rows.length,1);
  rows=extend(extend(rows,20000,research),30000,classify("away",0,""));
  const r=report(rows,35000);
  assert.equal(r.longest,20000);assert.equal(credit(r),20000);
  assert.equal(r.times.idle,10000);assert.equal(r.times.unknown,5000);
});
test("reminder threshold, recovery and cooldown",()=>{
  let rows=extend([],179999,off);
  assert.equal(reminder(rows,-Infinity,300000),false);
  rows=extend(rows,180000,off);
  assert.ok(reminder(rows,-Infinity,300000));
  assert.equal(reminder(rows,180000,300000),false);
  assert.equal(reminder(extend(rows,181000,work),-Infinity,300000),false);
  assert.equal(report(rows,180000).interruptions,1);
});
test("personal learner only consumes corrections and waits for both labels",()=>{
  const examples=Array(15).fill({...off,corrected:true,label:"research"});
  const m=train(undefined,[...examples,work,off]);
  assert.equal(m.no,0);assert.equal(m.yes,15);
  assert.equal(classify("social",0,"",m).label,"distraction");
  const trained=train(m,Array(10).fill({...research,match:0,corrected:true,label:"distraction"}));
  assert.equal(classify("social",0,"",trained).label,"research");
  assert.equal(classify("away",0,"",trained).label,"idle");
});
test("monitored time, finish replay, plan and deletion preserve earned light",()=>{
  const r=transition({revision:1,plan:[{id:"p",label:"essay",complete:false}]},{type:"start",monitored:true,id:"s",goal:"essay",checkpointId:"p"},0);
  assert.equal(totals(r.focus,2000000).pools,0);
  const action={type:"finish",id:"s",done:"draft",next:"",confirmed:true,blocks:extend(extend([],450000,work),900000,research)};
  const done=transition(r,action,2000000);
  assert.equal(totals(done.focus,2000000).pools,1);assert.ok(done.plan[0].complete);
  assert.equal(transition(done,action,2500000),done);
  const cleared=transition(done,{type:"clearAttention"},3000000);
  assert.equal(cleared.focus.history[0].attention,undefined);
  assert.equal(totals(cleared.focus,3000000).pools,1);
});
test("host exceptions and sensitive sites take priority over matching",()=>{
  assert.equal(context(tab,terms,["youtube.com"]).source,"approved");
  assert.equal(context(tab,terms,["youtube.com"],["youtube.com"]).source,"other");
  assert.equal(context({...tab,url:"https://bank.example"},terms,["bank.example"]).source,"other");
  assert.equal(context({...tab,title:"Football highlights"},terms).source,"entertainment");
});
test("short switches are uncertain but consecutive off-task categories add up",()=>{
  const first=extend([],20000,off);
  assert.equal(report(first,20000).times.unknown,20000);
  const second=extend(first,40000,classify("entertainment",0,""));
  assert.equal(report(second,40000).times.distraction,40000);
});
test("manual credit and monitored gaps coexist across a break",()=>{
  let record={revision:1,focus:{history:[{duration:800000}]}};
  record=transition(record,{type:"start",monitored:true,id:"current",goal:"Task"},0);
  record=transition(record,{type:"pause",id:"current"},100000);
  record=transition(record,{type:"resume",id:"current"},200000);
  record=transition(record,{type:"finish",id:"current",done:"Progress",next:"",confirmed:false,blocks:extend([],100000,work)},300000);
  assert.equal(totals(record.focus,300000).pools,1);
  assert.equal(record.focus.history[1].attention.times.unknown,100000);
});

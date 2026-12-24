import test from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./backup-fixture.mjs";
import {pauseInterrupted,rememberClock} from "../app/desktop-session.ts";

test("only an active desktop timer writes recovery timestamps, including at Quit",()=>{
  const events=new EventTarget(),writes=[];
  let interval,cleared=false;
  const originals=["window","localStorage","location"].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]);
  try{
    const expose=(key,value)=>Object.defineProperty(globalThis,key,{value,configurable:true});
    expose("window",Object.assign(events,{chrome:{webview:{}},
      setInterval:(fn,ms)=>{assert.equal(ms,15000);interval=fn;return 1},
      clearInterval:()=>{cleared=true}}));
    expose("localStorage",{setItem:(key,v)=>writes.push(JSON.parse(v))});
    expose("location",{origin:"http://localhost:3000"});
    const s=running().focus.active;
    assert.equal(rememberClock(s),undefined);
    location.origin="https://after-hours.test";
    assert.equal(rememberClock({...s,since:null}),undefined);
    assert.equal(writes.length,0);
    const stop=rememberClock(s);
    interval();
    events.dispatchEvent(new Event("after-hours-exit"));
    stop();
    events.dispatchEvent(new Event("pagehide"));
    assert(cleared);
    assert.equal(writes.length,3);
    assert(writes.every(x=>x.id===s.id && x.since===s.since && Number.isSafeInteger(x.time)));
  }finally{
    for(const [key,d] of originals)if(d)Object.defineProperty(globalThis,key,d);else delete globalThis[key];
  }
});
function running(){
  const r=fixture().data.doors[0][1];
  r.focus.active.since=920000;
  return r;
}
test("desktop recovery counts only the saved stretch, preserves history and pauses once",()=>{
  const r=running();
  const stamp=JSON.stringify({id:"second",since:920000,time:925000});
  const next=pauseInterrupted(r,stamp,6000,5000000);
  assert.equal(next.focus.active.banked,11000);
  assert.equal(next.focus.active.since,null);
  assert.equal(next.revision,r.revision+1);
  assert.deepEqual(next.focus.history,r.focus.history);
  assert.deepEqual(next.focus.model,r.focus.model);
  assert.equal(pauseInterrupted(next,stamp,6000,6000000),next);
});
test("stale, damaged or absent clock cannot invent credit or discard observed intervals",()=>{
  for(const stamp of [null,"broken",'{"id":"second","since":100,"time":999999}',
    '{"id":"other","since":920000,"time":999999}']){
    const r=running();
    assert.equal(pauseInterrupted(r,stamp,0,5000000).focus.active.banked,6000);
    assert.equal(pauseInterrupted(r,stamp,9100,5000000).focus.active.banked,9100);
  }
});
test("manual desktop recovery clamps future stamps and never opts into monitoring",()=>{
  const r=running();
  delete r.focus.active.monitored;
  const stamp=JSON.stringify({id:"second",since:920000,time:9999999});
  const active=pauseInterrupted(r,stamp,0,922000).focus.active;
  assert.equal(active.banked,8000);
  assert.equal(active.monitored,undefined);
  assert.equal(active.since,null);
});

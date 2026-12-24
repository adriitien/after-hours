import test from "node:test";
import assert from "node:assert/strict";
import {checkOllama,localChat,autoKey,model,checkBrowserModel} from "../app/ollama.ts";

function native(t){
  const messages=[];
  const preferences=new Map();
  const port=Object.assign(new EventTarget(),{
    postMessage(value){messages.push(value)},
    reply(id,fields){
      this.dispatchEvent(new MessageEvent("message",{data:{channel:"after-hours-ai-result",id,...fields}}));
    }
  });
  for(const [key,value] of Object.entries({
    window:{chrome:{webview:port}},location:{origin:"https://after-hours.test"},
    localStorage:{getItem:key=>preferences.get(key)??null}
  })){
    const prior=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>{if(prior)Object.defineProperty(globalThis,key,prior);else delete globalThis[key]});
  }
  t.mock.method(globalThis,"fetch",async()=>assert.fail("Desktop must not fetch loopback URLs from the page"));
  return {port,messages,preferences};
}

test("desktop is idle until requested and check never authorises startup",async t=>{
  const {port,messages,preferences}=native(t);
  await checkBrowserModel({});
  assert.deepEqual(messages,[]);
  preferences.set(autoKey,"true");
  const status=checkOllama();
  const msg=messages[0];
  assert.equal(msg.action,"check");
  assert.equal(msg.auto,false);
  assert.equal(msg.body,undefined);
  port.reply(msg.id,{status:"Available"});
  assert.equal(await status,"Available");
});

test("desktop AI transmits only the requested body and honours the explicit preference",async t=>{
  const {port,messages,preferences}=native(t);
  for(const auto of [false,true]){
    if(auto)preferences.set(autoKey,"true");
    const body=JSON.stringify({model});
    const result=localChat({signal:new AbortController().signal,body,headers:{"ignored":"none"}});
    const msg=messages.at(-1);
    assert.equal(msg.auto,auto);
    assert.equal(msg.body,body);
    assert(!("headers" in msg)&&!("url" in msg));
    port.reply("stale",{error:"old"});
    port.reply(msg.id,{content:"test",reason:"stop"});
    assert.deepEqual(await (await result).json(),{message:{content:"test"},done_reason:"stop"});
  }
});

test("abort sends a scoped cancellation and a late result cannot replace the next error",async t=>{
  const {port,messages}=native(t);
  const controller=new AbortController();
  const first=localChat({signal:controller.signal,body:"{}"});
  controller.abort();
  await assert.rejects(first,{name:"AbortError"});
  assert.equal(messages[1].action,"cancel");
  assert.equal(messages[1].id,messages[0].id);
  await assert.rejects(localChat({signal:controller.signal,body:"{}"}),{name:"AbortError"});
  assert.equal(messages.length,2);
  const second=localChat({signal:new AbortController().signal,body:"{}"});
  port.reply(messages[0].id,{content:"late"});
  port.reply(messages[2].id,{error:"Model unavailable"});
  await assert.rejects(second,/Model unavailable/);
});

import test from "node:test";
import assert from "node:assert/strict";
import {estimate,repeatedMistake,day,profile,recordAnswer} from "../app/learning.ts";
import {retrieve,generate,evaluate} from "../app/tutor-ai.ts";
const a={id:"1",concept:"Loops",time:100,grade:"correct",assisted:false};
const wrong={...a,grade:"incorrect"};
test("checkpoint session and selected work drive bounded retrieval",()=>{
 const rows=retrieve({brief:{text:"Brief"},rubric:{text:"Rules"}},{goal:"loops",done:"iteration"},{sources:["other","loops","loops iteration"].map(text=>({where:"work",text}))});
 assert.equal(rows[3].text,"loops iteration");assert.equal(rows.length,5);
});
const signal=new AbortController().signal;
test("local structured generation rejects fabricated references and missing answers",async t=>{
 let data={source:"2",question:"why",hint:"a",stronger:"b",answer:"c",concept:"Loops",follow:"how",solution:"d"};
 t.mock.method(global,"fetch",async(url,opt)=>{
  assert.equal(url,"http://127.0.0.1:11434/api/chat");assert.equal(opt.redirect,"error");
  return Response.json({message:{content:JSON.stringify(data)}});
 });
 const run=()=>generate([{where:"work",text:"loops"}],"","oral",signal);
 await assert.rejects(run);data.source="1";const card=await run();assert.equal(card.evidence.where,"work");
 data.solution="";await assert.rejects(run);
 data={grade:"good",feedback:"ok",mistake:"none"};await assert.rejects(()=>evaluate(card,"a",false,signal));
 data.grade="uncertain";assert.equal((await evaluate(card,"a",true,signal)).grade,"uncertain");
});
test("BKT excludes uncertainty, help and disputes, counts delayed recall",()=>{
 const score=rows=>estimate(rows," loops ");
 assert.equal(score([{...a,assisted:true},{...a,disputed:true},{...a,grade:"uncertain"}]).count,0);
 assert.ok(score([a]).p>.25);assert.ok(score([wrong]).p<.25);
 assert.deepEqual(score([a,a]),score([a]));
 assert.equal(score([a,{...a,time:100+day}]).due,100+4*day);
 assert.equal(score([wrong,wrong]).errors,2);
 assert.equal(profile([a,{...a,concept:"loops"}]).length,1);
});
test("hint and reveal assistance persist, duplicate answer rejected",()=>{
 for(const c of [{hints:1},{revealed:true}]){
 const state=recordAnswer({cards:[c],attempts:[]},c,a,100);
 assert.equal(state.attempts[0].assisted,true);
 assert.throws(()=>recordAnswer(state,c,a,101));
 }
});

test("assistance schedules review without blocking the first independent answer",()=>{
 const rows=[{...a,assisted:true},a];
 assert.equal(estimate(rows,"loops").count,1);
 assert.equal(estimate([...rows,a],"loops").count,1);
 assert.equal(estimate([...rows,{...wrong,disputed:true}],"loops").errors,0);
});
test("active recall spacing grows to 30 days and resets after a miss",()=>{
 const rows=[];
 let time=100;
 for(const interval of [1,3,7,14,30,30]){
  rows.push({...a,time});
  time+=day*interval;
  assert.equal(estimate(rows,"loops").due,time);
 }
 assert.equal(estimate(rows,"loops").level,"Apply to a new case");
 assert.equal(estimate([...rows,{...wrong,time}],"loops").due,time+day);
});
test("repeated misconception needs two independent similar errors",()=>{
 const cards=["Ignores early return before division","Missing early return before division"].map((mistake,i)=>({result:{id:String(i),mistake}}));
 const rows=[{...wrong,id:"0"},wrong];
 assert.ok(repeatedMistake(cards,rows,"Loops"));
 assert.equal(repeatedMistake(cards,[wrong,{...rows[0],disputed:true}],"Loops"),undefined);
});
test("work questions cannot cite rubric or session in place of code",async t=>{
 const rows=retrieve({brief:{text:"Brief"},rubric:{text:"Rules"}},{goal:"loops",done:"iteration"},{sources:[{where:"main.py",text:"for x in xs: print(x)"}]});
 let source="2";
 t.mock.method(global,"fetch",async(url,opt)=>{
  const request=JSON.parse(opt.body);
  assert.deepEqual(request.format.properties.source.enum,["3"]);
  return Response.json({message:{content:JSON.stringify({source,question:"why",hint:"a",stronger:"b",answer:"c",concept:"Loops",follow:"how",solution:"d"})}});
 });
 await assert.rejects(()=>generate(rows,"","Exam",signal));
 source="3";
 assert.equal((await generate(rows,"","Oral defence",signal)).evidence.where,"main.py");
});

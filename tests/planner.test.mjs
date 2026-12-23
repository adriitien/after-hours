import {test} from "node:test";
import assert from "node:assert/strict";
import {extract,validate,order,accept} from "../app/planner.ts";
import {decode,analyse,model,scoreTask} from "../app/local-analysis.ts";
import {transition} from "../app/focus.ts";
import {progress} from "../app/checkpoints.ts";
const r={brief:{text:"Design the model. Submit a PDF. Maximum 500 words."},rubric:{text:"Quality 15 marks\nStyle"},unit:"marks",criteria:[],due:"",revision:2,plan:[{id:"old",label:"Outline",complete:true}]};
const tasks=extract(r);

test("extracts grounded candidates and leaves missing marks blank",()=>{
 assert.deepEqual(tasks.map(t=>t.kind),["requirement","deliverable","constraint","criterion","criterion"]);
 assert.deepEqual(tasks.slice(-2).map(t=>t.score),[15,null]);
 assert.equal(validate(tasks,r),"");
 assert.match(validate([{...tasks[0],quote:"Invented"}],r),/quote/);
});
test("search respects dependencies and rejects cycles",()=>{
 const [a,b]=tasks;
 assert.deepEqual(order([b,a],"",0),[a,b]);
 assert.match(validate([{...a,after:[b.id]},b],r),/Circular/);
 assert.equal(order([{...a,minutes:30},{...b,after:[],score:50,minutes:30}],"",0)[0].id,b.id);
});
test("model output uses fresh IDs and cannot set completion or marks",()=>{
 const [a,b]=decode({tasks:[{...tasks[0],complete:true,score:55},{...tasks[1],after:[1]}]});
 assert.equal(a.complete,undefined);
 assert.equal(a.score,null);
 assert.deepEqual(b.after,[a.id]);
 assert.throws(()=>decode({tasks:[{...tasks[0],after:[3]}]}));
});
test("accept appends and linked focus completion updates progress",()=>{
 const saved=accept(r,[tasks[0]],0);
 assert.equal(progress(saved.plan).percent,50);
 assert.throws(()=>accept(saved,tasks,0));
 const started=transition(saved,{type:"start",id:"s",goal:"Work",checkpointId:tasks[0].id},0);
 assert.throws(()=>accept(started,[tasks[2]],0));
 const ended=transition(started,{type:"finish",id:"s",done:"Built",confirmed:true,next:""},900000);
 assert.equal(progress(ended.plan).percent,100);
 assert.equal(ended.focus.history.length,1);
 assert.equal(r.plan.length,1);
});

test("local adapter sends only reviewed content and processes all sections sequentially",async t=>{
 const calls=[];
 t.mock.method(globalThis,"fetch",async (url,options)=>{
   calls.push({url,options});
   return Response.json(url.endsWith("tags")?{models:[{name:model,size:2e9}]}:
     {message:{content:JSON.stringify({tasks:calls.length<=4?[{...tasks[0],evidence:1}]:[]})}});
 });
 const result=await analyse({...r,focus:{history:[{done:"private notes"}]}},new AbortController().signal);
 assert.equal(result[0].label,tasks[0].label);
 assert.deepEqual(calls.map(x=>x.url),["http://127.0.0.1:11434/api/tags","http://127.0.0.1:11434/api/chat"]);
 const request=JSON.parse(calls[1].options.body);
 assert.equal(request.model,"qwen3.5:4b-q4_K_M");
 assert.equal(request.think,false);
 assert.ok(!request.format.properties.tasks.items.required.includes("after"));
 assert.equal(request.keep_alive,0);
 assert.equal(calls[1].options.redirect,"error");
 assert.ok(!calls[1].options.body.includes("private notes"));
 const long={...r,brief:{text:"\u{1f33f} and a quote \".\n".repeat(800)}};
 const progress=[];
 const rows=await analyse(long,new AbortController().signal,(i,n)=>progress.push([i,n]));
 const chunks=calls.slice(3).map(c=>JSON.parse(c.options.body));
 assert.ok(chunks.length>2);
 assert.equal(rows.filter(t=>!t.provenance).length,1);
 assert.equal(rows.filter(t=>t.provenance==="rule").length,1);
 assert.deepEqual(progress.at(-1),[chunks.length,chunks.length]);
 assert.equal(chunks.at(-1).keep_alive,0);
 assert.equal(chunks[0].keep_alive,"2m");
 const payloads=chunks.map(x=>x.messages[1].content);
 assert.ok(payloads.every(s=>Buffer.byteLength(s)<=5500));
 const passages=payloads.flatMap(s=>JSON.parse(s).passages);
 for(const key of ["brief","rubric"]) assert.equal(passages.filter(x=>x[1]===key).map(x=>x[2]).join(""),long[key].text);
 const abort=new AbortController();
 const before=calls.length;
 await assert.rejects(analyse(long,abort.signal,i=>{if(i===1) abort.abort()}),{name:"AbortError"});
 assert.ok(calls.length<=before+2);
});
test("recover graded qualities without weighting limits or penalties",()=>{
 const rubric={text:"Search correctness 10 marks. Report clarity 5 marks. Late penalty 2 marks."};
 const sample={...r,rubric};
 for(const [quote,score] of [["Search correctness 10 marks.",10],["Report clarity 5 marks.",5],
   ["Late penalty 2 marks.",null],["Invented 8 marks.",null]]){
   const result=scoreTask({...tasks[0],kind:"constraint",source:"rubric",quote},sample);
   assert.equal(result.score,score);
   assert.equal(result.kind,score===null?"constraint":"criterion");
 }
 assert.equal(scoreTask(tasks[2],sample).score,null);
});

test("table rows need a consistent explicit total, and late submission items survive selection",()=>{
 const record={...r,total:"10",brief:{text:Array.from({length:55},(_,i)=>"Implement feature "+i+".").join("\n")+"\nSubmit a zip archive.\nMandatory oral discussion."},
 rubric:{text:"Category Component Marks\nTask 1: Build 2\nDiscussion:3\nEvidence5\nTOTAL 10"}};
 const rows=extract(record);
 assert.deepEqual(rows.slice(0,3).map(t=>t.score),[2,3,5]);
 assert.ok(rows.slice(0,40).some(t=>t.quote.includes("zip")));
 assert.ok(rows.slice(0,40).some(t=>t.quote.includes("oral")));
 assert.equal(validate(rows.slice(0,40),record),"");
 assert.ok(extract({...record,total:"11"}).every(t=>t.score===null));
 assert.equal(order(rows,"",0).length,rows.length);
});

test("live two-row response recovers five distinct quotes without reusing model marks",async t=>{
 const sample={...r,brief:{text:"Implement A* search. Submit a PDF report. Maximum 500 words."},
   rubric:{text:"Search correctness 10 marks. Report clarity 5 marks."}};
 const response=[
  {...tasks[0],source:"rubric",kind:"criterion",label:"Implement A* search algorithm",quote:"Search correctness 10 marks"},
  {...tasks[2],source:"brief",kind:"constraint",label:"Write PDF report under 500 words",quote:"Maximum 500 words"}];
 t.mock.method(globalThis,"fetch",async url=>Response.json(url.endsWith("tags")?{models:[{name:model,size:2e9}]}:
   {message:{content:JSON.stringify({tasks:response.map((x,i)=>({...x,evidence:i===0?4:3}))})}}));
 const rows=await analyse(sample,new AbortController().signal);
 assert.equal(validate(rows,sample),"");
 assert.equal(rows.length,5);
 assert.equal(rows.filter(t=>t.provenance==="rule").length,3);
 assert.deepEqual(rows.filter(t=>t.kind==="criterion").map(t=>t.score),[10,5]);
 assert.equal(rows.find(t=>t.kind==="constraint").score,null);
 for(const [check,work] of [["10 marks","A*"],["500","PDF"]]){
   const row=rows.find(t=>t.quote.includes(check));
   assert.deepEqual(row.after,[rows.find(t=>t.quote.includes(work)).id]);
 }
 const {recoverCoverage}=await import("../app/local-analysis.ts");
 assert.deepEqual(recoverCoverage(rows,sample),rows);
});

test("a unique partial criterion is enriched once instead of scoring a duplicate",async ()=>{
 const {recoverCoverage}=await import("../app/local-analysis.ts");
 const sample={...r,rubric:{text:"Report clarity 5 marks."}};
 const rows=recoverCoverage([{...tasks[3],quote:"Report clarity",score:null}],sample);
 const criteria=rows.filter(t=>t.kind==="criterion");
 assert.equal(criteria.length,1);
 assert.equal(criteria[0].score,5);
 assert.equal(criteria[0].quote,sample.rubric.text);
});

test("third live sample separates positive instructions from actual restrictions",async ()=>{
 const {recoverCoverage}=await import("../app/local-analysis.ts");
 const sample={...r,brief:{text:"Implement A* search. Submit a PDF report. Maximum 500 words."},
   rubric:{text:"Search correctness 10 marks. Report clarity 5 marks."}};
 const rows=extract(sample);
 rows[0].kind="constraint";
 const fixed=recoverCoverage(rows,sample);
 assert.deepEqual(fixed.map(t=>[t.kind,t.score]),[
  ["requirement",null],["deliverable",null],["constraint",null],["criterion",10],["criterion",5]]);
 assert.equal(fixed[0].provenance,"rule");
 assert.equal(fixed[0].id,rows[0].id);
 assert.deepEqual(recoverCoverage(fixed,sample),fixed);
 const restricted={...sample,brief:{text:"Implement using only Python."}};
 assert.equal(recoverCoverage(extract(restricted),restricted)[0].kind,"constraint");
});

test("pack the notebook and saved artefacts before uploading without creating cycles",async ()=>{
 const {linkSubmission}=await import("../app/planner.ts");
 const rows=["Submit a zip archive","Your Jupyter notebook","Saved artefacts","Submit via Moodle portal"]
   .map((quote,i)=>({...tasks[0],quote,id:String(i),after:[]}));
 linkSubmission(rows);
 linkSubmission(rows);
 assert.deepEqual(rows.map(t=>t.after),[["1","2"],[],[],["0"]]);
 rows[0].after=[];
 rows[1].after=["0"];
 linkSubmission(rows);
 assert.deepEqual(rows[0].after,["2"]);
});

test("passage references cannot fabricate, overwrite or borrow evidence from another batch",async()=>{
 const {resolveEvidence}=await import("../app/local-analysis.ts");
 const passages=[{quote:"Design the model.",source:"brief"}];
 const row={...tasks[0],quote:"Invented",source:"rubric",evidence:1};
 const [resolved]=resolveEvidence({tasks:[row]},passages);
 assert.deepEqual([resolved.source,resolved.quote],["brief","Design the model."]);
 for(const evidence of [0,-1,2,"1",1.2,undefined])
   assert.throws(()=>resolveEvidence({tasks:[{...row,evidence}]},passages));
});

test("focused mode reads late obligations in one request and keeps rules independent",async t=>{
 const record={...r,brief:{text:"Context only. ".repeat(1200)+"Submit a zip archive. Maximum 500 words."}};
 const requests=[];
 t.mock.method(globalThis,"fetch",async(url,o)=>{
   if(url.endsWith("tags")) return Response.json({models:[{name:model,size:3e9}]});
   const req=JSON.parse(o.body);
   requests.push(req);
   const data=JSON.parse(req.messages[1].content);
   const [evidence]=data.passages.find(x=>x[2].includes("zip archive"));
   return Response.json({message:{content:JSON.stringify({tasks:[{
     evidence,label:"Submit archive",kind:"deliverable",minutes:15,difficulty:1,after:[]
   }]})}});
 });
 const rows=await analyse(record,new AbortController().signal,undefined,undefined,"focused");
 assert.equal(requests.length,1);
 assert.ok(Buffer.byteLength(requests[0].messages[1].content)<=4000);
 assert.equal(requests[0].options.num_predict,1200);
 assert.ok(rows.some(t=>t.quote.includes("zip archive") && !t.provenance));
 assert.ok(rows.some(t=>t.score===15 && t.provenance==="rule"));
 assert.equal(validate(rows,record),"");
});

test("partial response keeps valid tasks and maps original prerequisite positions",async()=>{
 const {parseSection}=await import("../app/local-analysis.ts");
 const warnings=[];
 const row={...tasks[0],evidence:1};
 const list=[row,{...row,evidence:99},{...row,evidence:2,after:[1,2,3,20]}, {...row,after:[3]}];
 const result=parseSection(JSON.stringify({tasks:list}),tasks,1,x=>warnings.push(x));
 assert.equal(result.length,3);
 assert.deepEqual(result[1].after,[result[0].id]);
 assert.deepEqual(result[2].after,[result[1].id]);
 assert.match(warnings[0],/task 2 skipped .invalid passage ID/);
 assert.match(warnings[0],/task 3 needs a prerequisite review/);
});
test("malformed or completely unusable responses fail clearly without echoing private text",async()=>{
 const {parseSection}=await import("../app/local-analysis.ts");
 const read=x=>parseSection(x,tasks,2,()=>{});
 assert.throws(()=>read("private notes"),e=>e.message.includes("malformed JSON") && !e.message.includes("private"));
 assert.throws(()=>read("{}"),/Section 2 returned no tasks array/);
 assert.throws(()=>read('{"tasks":[null]}'),/invalid passage ID/);
 assert.throws(()=>read(JSON.stringify({tasks:[{...tasks[0],evidence:1,minutes:0}]})),/invalid minutes/);
});

test("personal filter keeps original source, technical topics and disclosure obligations",async()=>{
 const {planningCopy,visibleTasks,filterNotice}=await import("../app/planning-preferences.ts");
 const text="Generative AI is not\npermitted. Submit a PDF. Implement an AI agent without fishing. Disclose AI use.";
 const record={...r,brief:{text},criteria:[{label:"No GenAI"},{label:"AI agent accuracy"}]};
 const copy=planningCopy(record,true);
 assert.equal(record.brief.text,text);
 assert.equal(planningCopy(record,false),record);
 assert.doesNotMatch(copy.brief.text,/permitted/);
 assert.match(copy.brief.text,/Submit a PDF.*Implement an AI agent.*Disclose AI use/);
 assert.deepEqual(copy.criteria,[record.criteria[1]]);
 for(const rule of ["Do not use ChatGPT","AI tools are prohibited","You must not use generative AI","No use of AI"]){
   assert.equal(filterNotice(rule+" and submit a PDF.").trim(),"submit a PDF.");
 }
 const result=visibleTasks([{...tasks[0],label:"Do not use ChatGPT"},tasks[1]],true);
 assert.equal(result.length,1);
 assert.deepEqual(result[0].after,[]);
});
test("technical maxima stay out of the draft and rubric reviews follow implementation",async()=>{
 const {linkWorkStages}=await import("../app/planner.ts");
 const record={...r,brief:{text:"Maximum Sustainable Yield, MSY = rK/4 fish per step.\nMaximum age A fish dies of old age 50 steps\nMaximum 500 words."}};
 assert.deepEqual(extract(record).filter(t=>t.source==="brief").map(t=>t.quote),["Maximum 500 words."]);
 const work={...tasks[0],label:"Build lake environment"};
 const check={...tasks[3],after:[],provenance:"table"};
 const evaluation={...work,after:[],id:"eval",label:"Test lake environment"};
 const rows=[check,evaluation,work];
 linkWorkStages(rows);
 assert.deepEqual(order(rows,"",0),[work,evaluation,check]);
 assert.deepEqual(check.after,["eval"]);
});
test("focused analysis uses local links and restores skipped numbered tasks",async()=>{
 const {recoverCoverage,parseSection}=await import("../app/local-analysis.ts");
 const warnings=[];
 const rows=parseSection(JSON.stringify({tasks:[{...tasks[0],evidence:1,after:[70]}]}),tasks,1,m=>warnings.push(m),12,true);
 assert.deepEqual(rows[0].after,[]);
 assert.deepEqual(warnings,[]);
 const record={...r,brief:{text:"In Task 2, you will build the controller."}};
 const recovered=recoverCoverage([{...tasks[3],after:[],provenance:"table",quote:"Task 2: Controller 5"}],record);
 assert.ok(recovered.some(t=>t.label.startsWith("Complete Task 2")));
});

test("full-run admin suggestions stay out of the plan and the preference covers limited AI use",async()=>{
 const {visibleTasks}=await import("../app/planning-preferences.ts");
 const labels=["Check email for code-related questions","Contact tutor for discussion session queries",
 "Prohibit group submissions","Consult Table 7 for tutor contact details",
 "Limit collaboration to high-level concept discussion","Avoid copying code from others or the internet",
 "Restrict AI use to learning and debugging only","Apply standard 5% daily late submission penalty",
 "Request extension via Special Consideration process","Review notation definitions in Table 8",
 "Implement Gymnasium-style environment reset and step","Attend mandatory individual oral discussion"];
 const sample=labels.map((label,i)=>({...tasks[0],id:String(i),label,quote:label}));
 assert.deepEqual(visibleTasks(sample,true).map(t=>t.label),labels.slice(10));
 assert.deepEqual(visibleTasks(sample,false).map(t=>t.label),[labels[6],...labels.slice(10)]);
 assert.equal(visibleTasks([{...sample[1],quote:"You must contact your tutor."}],true).length,1);
});
test("numbered rubric checks depend on their own work without a dense cross product",async()=>{
 const {linkWorkStages}=await import("../app/planner.ts");
 const build=Array.from({length:12},(_,i)=>({...tasks[0],id:"b"+i,after:[],quote:"In Task "+(i+1)+", you will build a model."}));
 const checks=build.map((t,i)=>({...tasks[3],id:"c"+i,after:[],provenance:"table",quote:"Task "+(i+1)+": model"}));
 linkWorkStages([...build,...checks]);
 assert.deepEqual(checks.map(t=>t.after),build.map(t=>[t.id]));
});

import test from "node:test";
import assert from "node:assert/strict";
import {importWork} from "../app/work-import.ts";
import {ZipWriter,BlobWriter,TextReader} from "@zip.js/zip.js";
import {checks,suggest,difference} from "../app/review-checks.ts";
import {split,basis,targets,validate,verdict,evidence,review} from "../app/reviewer.ts";
import {emptyDraft} from "../app/import-model.ts";

const record={...emptyDraft(),criteria:[{label:"Mean calculation",score:"4"}]};
record.brief.text="Calculate the mean";
record.rubric.text="Mean calculation";
const [target]=targets(record);
const work={sources:split("mean.py","def mean(x):\n    # TODO handle empty\n    return sum(x)/len(x)"),context:"prior example"};
const data=evidence(record,work,target);
const raw={rule:1,work:1,status:"likely issue",reason:"Bug",action:"Check",band:"low"};
test("notebooks preserve cell locations but exclude executable outputs",async()=>{
  const file=new File([JSON.stringify({cells:[{cell_type:"code",source:["print(1)\n"],outputs:["private"]}]})],"lab.ipynb");
  const result=await importWork([file]);
  assert.match(result.sources[0].where,/cell 1/);
  assert.doesNotMatch(JSON.stringify(result),/private/);
});
test("ZIP import skips hidden and unrelated content",async()=>{
  const writer=new ZipWriter(new BlobWriter(),{useWebWorkers:false});
  for(const path of ["lab/test.py",".secret.txt","lab/image.png"])await writer.add(path,new TextReader("pass"));
  const result=await importWork([new File([await writer.close()],"lab.zip")]);
  assert.equal(result.sources.length,1);
  assert.equal(result.skipped.length,2);
});
test("imports reject ambiguous paths and empty work",async()=>{
  const file=new File(["x"],"a.js");
  await assert.rejects(importWork([file,file]),/Duplicate/);
  await assert.rejects(importWork([]),/No readable/);
});
test("evidence cannot cite invented work or rules",()=>{
  assert.equal(validate(raw,target,data).work.text,work.sources[0].text);
  for(const bad of [{rule:99},{work:0},{work:1.4},{work:"1"},{status:"verified"},{action:""}])
    assert.throws(()=>validate({...raw,...bad},target,data));
  assert.equal(validate({...raw,status:"missing evidence"},target,data).band,"unknown");
});
test("contradictions and weak evidence stay uncertain",()=>{
  assert.equal(verdict({defect:true,relevant:true,meets:true}),"unable to assess");
  assert.equal(verdict({defect:false,relevant:false,meets:false}),"missing evidence");
  assert.throws(()=>verdict({}));
});
test("quick checks and revisions don't modify work or progress",()=>{
  const before=structuredClone(work);
  assert.equal(checks(work,[target]).flags.length,2);
  assert.deepEqual(work,before);
  assert.equal(basis(record),basis({...record,revision:10,focus:{}}));
  assert.notEqual(basis(record),basis({...record,criteria:[]}));
  assert.equal(difference(raw,{status:"supported"}),"Possible improvement");
});
test("recommendations respect dependencies and completion",()=>{
  const plan=[{id:"a",label:"Read brief"},{id:"b",label:"Mean calculation",detail:{after:["a"]}}];
  const rows=[{target,...raw}];
  assert.equal(suggest(plan,rows).id,"a");
  plan[0].complete=true;
  assert.equal(suggest(plan,rows).id,"b");
  assert.equal(plan[1].complete,undefined);
});
test("only local requests, valid results and bounded evidence",async t=>{
  const calls=[];
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    assert.ok(url.startsWith("http://127.0.0.1:11434/api/"));
    assert.equal(opts.redirect,"error");
    calls.push(url);
    if(url.endsWith("tags"))return Response.json({models:[{name:"qwen3.5:4b-q4_K_M",size:2e9}]});
    assert.ok(opts.body.includes("prior example"));
    return Response.json({message:{content:JSON.stringify({...raw,defect:true,relevant:true,meets:false})}});
  });
  assert.equal((await review(record,work,target,new AbortController().signal)).status,"likely issue");
  assert.equal(calls.length,2);
});
test("static checks flag shared defaults and bare except without executing code",()=>{
  const sources=split("example.py","def appendItem(items=[]):\n    try: pass\n    except: pass");
  const result=checks({sources},[{label:"Append item"}]);
  assert.equal(result.flags.length,2);
  assert.equal(result.gaps.length,0);
});

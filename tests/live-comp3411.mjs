import {planningCopy,visibleTasks,referenceOnly,aiRestriction} from "../app/planning-preferences.ts";
import {readFile} from "node:fs/promises";
import {homedir} from "node:os";
import {join} from "node:path";
import {analyse,model} from "../app/local-analysis.ts";
import {focusedBatch,evidenceBatches,tableCriteria} from "../app/analysis-input.ts";
import {extract,order,supported,validate} from "../app/planner.ts";

async function sample() {
  // PDF.js initialises its drawing helpers at import. This test only reads text.
  globalThis.DOMMatrix ??= class {  };
  Uint8Array.prototype.toHex ??= function(){return Buffer.from(this).toString("hex");};
  const pdf=await import("../public/pdfjs/pdf.min.mjs");
  pdf.GlobalWorkerOptions.workerSrc=new URL("../public/pdfjs/pdf.worker.min.mjs",import.meta.url).href;
  const file=process.argv.slice(2).find(x=>!x.startsWith("--")) ??
    join(homedir(),"Downloads","COMP3411_Assgn2 (1).pdf");
  const loading=pdf.getDocument({data:new Uint8Array(await readFile(file)),isEvalSupported:false,verbosity:0});
  try {
    const doc=await loading.promise;
    if(doc.numPages!==14) throw Error("Expected the 14-page COMP3411 assignment.");
    const pages=[];
    for(let n=1;n<=doc.numPages;n++){
      const content=await (await doc.getPage(n)).getTextContent();
      pages.push(content.items.map(i=>i.str===undefined?"":i.str+(i.hasEOL?"\n":" ")).join("").trim());
    }
    if(!pages[0].includes("COMP3411") || pages.some(p=>!p)) throw Error("Unexpected PDF or empty page.");
    const start=pages[10].search(/Table\s*6\s*:\s*Assessment Criteria/i);
    const end=pages[10].search(/TOTAL\s*25/i);
    if(start<0 || end<start) throw Error("Check Table 6 on page 11.");
    const rubric=pages[10].slice(start,end+pages[10].slice(end).match(/^TOTAL\s*25/i)[0].length);
    pages[10]=pages[10].replace(rubric,"");
    return {brief:{text:pages.join("\n")},rubric:{text:rubric},criteria:[],unit:"marks",total:"25",due:""};
  } finally {await loading.destroy();}
}

try {
  const original=await sample();
  const r=planningCopy(original,true);
  const focused=process.argv.includes("--focused");
  const quick=process.argv.includes("--quick");
  if(quick && focused) throw Error("Choose either --quick or --focused.");
  if(quick) {
    const lines=r.brief.text.split("\n").filter(line=>/must attend|zID_assignment2\.zip|\.ipynb|saved artefacts|moodle assignment portal/i.test(line));
    r.brief.text=lines.join("\n");
    console.log("Quick sample only: selected submission lines and Table 6.");
  }
  const sections=evidenceBatches(r);
  if(quick && sections.length!==1) throw Error("Expected one short request.");
  const passages=sections.flatMap(section=>section.passages);
  for(const key of ["brief","rubric"]) {
    if(passages.filter(x=>x.source===key).map(x=>x.quote).join("")!==r[key].text) throw Error("Section text lost");
  }
  console.log("14-page PDF, planned requests:",focused?1:sections.length,"Table weights:",tableCriteria(r).map(t=>t.score).join(", "));
  if(focused) {
    const selection=focusedBatch(r);
    console.log("Focused mode: one model request,",selection.passages.length,"passages,",Buffer.byteLength(selection.content),"bytes");
  }
  const expected=[2,2,2,2,6,6,5];
  if(String(tableCriteria(r).map(t=>t.score))!==String(expected)) throw Error("Unexpected rubric weights.");
  const checks=[
    ["Named ZIP",/zID_assignment2\.zip/i],["Notebook",/\.ipynb|jupyter notebook/i],
    ["Saved artefacts",/saved artefacts|training histories/i],["Moodle portal",/moodle assignment portal/i],
    ["Mandatory oral",/must attend|mandatory individual oral/i]
  ];
  const covers=(rows,re)=>rows.some(t=>t.source==="brief" && supported(t,r) && re.test(t.quote.replace(/\s+/g," ")));
  if(focused){
    const selected=focusedBatch(r).passages;
    for(const n of [1,2,3]) {
      if(!selected.some(t=>new RegExp("In Task "+n+",? you will","i").test(t.quote.replace(/\s+/g," "))))
        throw Error("Missing implementation overview for Task "+n);
    }
    const missed=checks.filter(([,re])=>!covers(selected,re));
    console.log("Selected submission checks:",checks.length-missed.length,"of",checks.length);
    if(missed.length) throw Error("Missing from selection: "+missed.map(x=>x[0]).join(", "));
  }
  const rules=visibleTasks(extract(r),true).slice(0,40);
  const dry=process.argv.includes("--dry-run");
  const raw=[];
  const start=Date.now();
  const elapsed=()=>Math.round((Date.now()-start)/1000)+"s";
  let current=0;
  let rows=rules;
  if(!dry){
    console.log("Local only:",model,"· allow several minutes per section. Ctrl+C stops the run.");
    const timer=setInterval(()=>console.log(elapsed(),current?"Waiting for section "+current:"Connecting to Ollama"),30000);
    try {
      rows=await analyse(r,new AbortController().signal,(i,n)=>{
        current=i;
        console.log(elapsed(),"Starting section",i,"of",n);
      },batch=>{
        raw.push(...batch);
        console.log(elapsed(),"AI rows:",batch.length,"with matched quotes:",batch.filter(t=>supported(t,r)).length);
      },focused?"focused":"full",message=>console.warn("Review:",message));
    } finally {clearInterval(timer);}
  }
  console.log(dry?"Offline checks only. No model requests.":"Live results after "+elapsed());
  const results=checks.map(([item,re])=>({item,rules:covers(rules,re),
    ...dry?{}:{rawAI:covers(raw,re),combined:covers(rows,re)}}));
  console.table(results);
  rows=visibleTasks(rows,true);
  const issue=validate(rows,original);
  const scores=rows.filter(t=>t.kind==="criterion" && t.score!==null).map(t=>t.score);
  console.log("Scored criteria:",scores.length,"Total:",scores.reduce((s,x)=>s+x,0));
  const ranked=issue?[]:order(rows,r.due,Date.now());
  const done=new Set();
  for(const t of ranked){
    if(t.after.some(id=>!done.has(id))) throw Error("Out of order prerequisite");
    done.add(t.id);
  }
  const links=rows.reduce((s,t)=>s+t.after.length,0);
  console.log("Checkpoints:",rows.length,"Dependencies:",links,"Ordered:",done.size);
  if(!dry){
    if(quick || focused) console.table(raw.map(t=>({label:t.label,evidence:t.quote.replace(/\s+/g," ").slice(0,120)})));
    console.log("Raw model rows:",raw.length,"Rule additions/corrections:",rows.filter(t=>t.provenance==="rule").length);
    console.log("Unmatched quotes:",rows.filter(t=>!supported(t,r)).length);
    console.table((issue?rows:ranked).slice(0,12).map(t=>({source:t.provenance??"AI",task:t.label.slice(0,65),minutes:t.minutes})));
  }
  if(issue) throw Error(issue);
  if(ranked.some(t=>referenceOnly(t)||aiRestriction(t.label))) throw Error("Reference-only item in the work plan");
  const positions=checks.map(([,re])=>ranked.findIndex(t=>covers([t],re)));
  const [zip,book,files,portal]=positions;
  if(positions.every(i=>i>=0) && !(book<zip && files<zip && zip<portal))
    throw Error("Check submission order: notebook and artefacts, then ZIP, then portal.");
  if(done.size!==rows.length || !links) throw Error("Incomplete order or no dependencies to evaluate.");
  if(String([...scores].sort((a,b)=>a-b))!==String([...expected].sort((a,b)=>a-b))) throw Error("Check missing or repeated rubric weights.");
  if(results.some(x=>!(dry?x.rules:x.combined))) throw Error("Missing submission evidence. See table.");
  if(quick && !dry && results.some(x=>!x.rawAI)) throw Error("AI missed a submission passage. Check the raw AI column.");
  if(!dry && !raw.some(t=>supported(t,r))) throw Error("No matched AI evidence.");
  console.log("Selected checks passed. Review task quality and prerequisites manually.");
} catch(e) {console.error(e.message,e.cause?.code??"");process.exitCode=1;}

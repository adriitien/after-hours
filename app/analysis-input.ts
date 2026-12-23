import type { RecordV1 } from "./import-model";
import type { Task } from "./planner";

// Only use bare numbers inside a labelled table with a matching explicit total.
export function tableCriteria(r:Pick<RecordV1,"rubric"|"unit"> & {total?:string}):Task[] {
  if (r.unit!=="marks") return [];
  const lines=r.rubric.text.split(/\r?\n/).map(s=>s.trim());
  const start=lines.findIndex(s=>/\b(?:component|criterion|criteria|category|description)\b.*\bmarks\s*$/i.test(s));
  const end=lines.findIndex((s,i)=>i>start && /^total\s*:?\s*\d+(\.\d+)?$/i.test(s));
  if(start<0 || end<=start) return [];
  const total=Number(lines[end].match(/\d+(?:\.\d+)?$/)?.[0]);
  if(!total || (r.total && Number(r.total)!==total)) return [];
  const tasks:Task[]=[];
  for(const quote of lines.slice(start+1,end)) {
    const m=quote.match(/^(.+?[a-z)]\s*:?\s*)(\d+(?:\.\d+)?)$/i);
    if(!m || /(?:penalty|subtotal|deduct|out of)\b/i.test(quote)) continue;
    const name=m[1].replace(/\(max score:\s*\d+\)/ig,"").replace(/:\s*$/,"").trim();
    if(!name) continue;
    tasks.push({id:crypto.randomUUID(),kind:"criterion",source:"rubric",quote,
      label:"Check work against "+name,score:Number(m[2]),minutes:30,difficulty:2,after:[]});
  }
  return tasks.length>1 && tasks.reduce((n,t)=>n+(t.score??0),0)===total ? tasks : [];
}

const bytes=(s:string)=>new TextEncoder().encode(s).length;

// Preserve all text, preferring paragraph and sentence boundaries over hard splits.
function splitText(text:string) {
  const parts:string[]=[];
  let part="",size=0;
  for(const ch of text) {
    const n=bytes(JSON.stringify(ch))-2;
    if(size+n>4900) {
      const boundary=Math.max(part.lastIndexOf("\n"),part.lastIndexOf(". "));
      const cut=boundary>part.length*.65 ? boundary+1 : part.length;
      parts.push(part.slice(0,cut));
      part=part.slice(cut);
      size=bytes(JSON.stringify(part))-2;
    }
    part+=ch;
    size+=n;
  }
  if(part) parts.push(part);
  return parts;
}

type Passage = Pick<Task,"source"|"quote">;

// Keep whitespace for lossless reconstruction. IDs are local to one request.
export function evidenceBatches(r:RecordV1) {
  const batches:{passages:Passage[];content:string}[]=[];
  let passages:Passage[]=[];
  function content(rows:Passage[],criteria?:unknown) {
    return JSON.stringify({passages:rows.map((p,i)=>[i+1,p.source,p.quote]),criteria});
  }
  function flush(hints?:unknown){
    if(!passages.length) return;
    const payload=content(passages,hints);
    batches.push({passages,content:bytes(payload)<=5500?payload:content(passages)});
    passages=[];
  }
  for(const source of ["brief","rubric"] as const){
    const boundary=source==="rubric" ? /(?<=\n)|(?<=[.!?])(?=\s)/u :
      /(?<=[.!?])(?=\s)|(?<=\n)(?=\s*(?:\d+[.)]\s|[-\u2022]|[A-Z]))/u;
    for(const raw of r[source].text.split(boundary)){
      if(!raw) continue;
      if(!raw.trim() && passages.at(-1)?.source===source &&
         bytes(content(passages))+bytes(JSON.stringify(raw))<=5500){
        passages.at(-1)!.quote+=raw;
        continue;
      }
      for(const chunk of splitText(raw)) {
        const row={source,quote:chunk};
        if(bytes(content([...passages,row]))>5500) flush();
        passages.push(row);
      }
    }
  }
  flush(r.criteria.map(({label,score,page})=>({label,score,page})));
  return batches;
}

// Rank across the whole brief, then take one bounded selection in source order.
// Keep explicit submission obligations ahead of optional background material.
export function focusedBatch(r:RecordV1) {
  const all=evidenceBatches(r).flatMap(b=>b.passages);
  const table=tableCriteria(r);
  const encode=(rows:Passage[])=>JSON.stringify({
    passages:rows.map((p,i)=>[i+1,p.source,p.quote])
  });
  function rank({source,quote}:Passage){
    if(source==="rubric") return table.length ? -1 : /\d+\s*(marks?|%)/i.test(quote)?7:3;
    if(/^\s*in task\s+\d+,?\s+you (?:will|must)\b/i.test(quote)) return 10;
    if(/^\s*(?:train|test|evaluate|compare)\b/i.test(quote)) return 7;
    if(/\.zip\b|\.ipynb|saved artefacts|mandatory individual|must attend|submission platform|submit (a|your|via)|upload (a|your|via)/i.test(quote)) return 9;
    if(/\b(due date|deadline|word limit|maximum \d+ words|must not|not permitted)\b/i.test(quote)) return 8;
    if(/^\s*(?:\d+[.)]\s*)?(?:task\s*\d+\b|implement|design|evaluate|build|calculate|compare|write|create|explain|analyse|justify)\b/i.test(quote)) return 6;
    if(/\b(must|required|implement|evaluate|develop|design|deliverable)\b/i.test(quote)) return 5;
    return 0;
  }
  const ranked=all.map((p,i)=>({p,i,priority:rank(p)}))
    .filter(x=>x.priority>=0 && x.p.quote.trim())
    .sort((a,b)=>b.priority-a.priority || a.i-b.i);
  const selected:typeof ranked=[];
  const seen=new Set<string>();
  for(const row of ranked){
    const key=row.p.quote.trim().replace(/\s+/g," ").toLowerCase();
    if(seen.has(key) || (row.priority===0 && selected.length>=6)) continue;
    if(bytes(encode([...selected,row].map(x=>x.p)))>4000) continue;
    seen.add(key);
    selected.push(row);
    if(selected.length===20) break;
  }
  if(!selected.length) return evidenceBatches(r)[0];
  const passages=selected.sort((a,b)=>a.i-b.i).map(x=>x.p);
  return {passages,content:encode(passages)};
}

import {previewDoor} from "./demo-content.ts";
import {loadRun,storageKey} from "./demo-state.ts";
import {duration} from "./focus.ts";
import {issues,type RecordV1} from "./import-model.ts";
import type {Entry} from "./import-store";
import type {Attempt,Card} from "./learning";
import {labels,sources} from "./attention.ts";

export const stores=["doors","reviews","learning"] as const;
export type Row=[string|string[],unknown];
export type Snapshot=Record<typeof stores[number],Row[]> & {local:[string,string][]};
export type Backup={format:"after-hours",version:1,schema:3,origin:string,saved:number,data:Snapshot};
const preference="after-hours.hide-ai-restrictions";
export const allowed=(k:string)=>k===storageKey||k===preference||/^after-hours-focus-[a-zA-Z0-9_-]+$/.test(k);
const text=(s:unknown)=>typeof s==="string";
const count=(n:number)=>Number.isSafeInteger(n)&&n>=0;
function check(value:unknown):asserts value {
  if(!value)throw Error("Invalid or incomplete After Hours backup.");
}

// IndexedDB preserves explicit undefined properties. Ordinary JSON drops them.
// Reserve one marker and reject unsupported types instead of silently losing data.
const marker="$afterHoursValue";
export function encode(value:unknown){
  return JSON.stringify(value,function(k,v){
    check(k!=="__proto__" && k!=="constructor" && k!=="prototype");
    if(v===undefined)return {[marker]:"undefined"};
    if(Object.is(v,-0))return {[marker]:"-0"};
    if(typeof v==="number")check(Number.isFinite(v));
    if(v && typeof v==="object")check(Array.isArray(v)||(Object.getPrototypeOf(v)===Object.prototype&&!Object.hasOwn(v,marker)));
    check(!(this[k] instanceof Date));
    return v;
  });
}

function unpack(value:unknown):unknown{
  if(!value||typeof value!=="object")return value;
  const obj=value as Record<string,unknown>;
  if(Object.hasOwn(obj,marker)){
    check(Object.keys(obj).length===1 && (obj[marker]==="undefined"||obj[marker]==="-0"));
    return obj[marker]==="-0"?-0:undefined;
  }
  for(const k of Object.keys(obj))obj[k]=unpack(obj[k]);
  return value;
}

function validateDoor(r:RecordV1){
  check(r.version===1&&r.doorId===previewDoor.id&&text(r.id)&&r.id&&count(r.revision)&&r.revision>0);
  check(Array.isArray(r.criteria)&&Array.isArray(r.brief.pages)&&Array.isArray(r.rubric.pages)&&!issues(r).length);
  check(text(r.course)&&text(r.due)&&["marks","%"].includes(r.unit));
  if(r.plan!==undefined){
    check(Array.isArray(r.plan)&&r.plan.every(p=>text(p.id)&&text(p.label)&&typeof p.complete==="boolean"));
    check(new Set(r.plan.map(p=>p.id)).size===r.plan.length);
  }
  if(!r.focus)return;
  const {active,history,model}=r.focus;
  check(Array.isArray(history)&&new Set(history.map(s=>s.id)).size===history.length);
  for(const s of history){
    check(text(s.id)&&text(s.goal)&&text(s.done)&&text(s.next)&&count(s.duration)&&count(s.started)&&count(s.finished));
    if(s.attention)check(labels.every(l=>count(s.attention!.times[l]))&&count(s.attention.corrections));
    if(s.earned!==undefined)check(count(s.earned));
  }
  if(active)check(text(active.id)&&text(active.goal)&&count(active.started)&&count(active.banked)&&
    (active.since===null||count(active.since))&&!history.some(s=>s.id===active.id)&&
    (!active.checkpointId||r.plan?.some(p=>p.id===active.checkpointId)));
  if(model)check(Array.isArray(model.weights)&&model.weights.every(Number.isFinite)&&count(model.yes)&&count(model.no));
}

export function validate(data:Snapshot){
  check(Object.keys(data).sort().join(",")==="doors,learning,local,reviews");
  for(const name of [...stores,"local"] as const){
    const rows=data[name];
    check(Array.isArray(rows)&&rows.every(row=>Array.isArray(row)&&row.length===2));
    check(new Set(rows.map(([key])=>encode(key))).size===rows.length);
  }
  check(data.doors.length<=1);
  const door=data.doors[0]?.[1] as RecordV1|undefined;
  if(data.doors.length){
    check(door&&data.doors[0][0]===previewDoor.id);
    validateDoor(door);
  }
  const work=new Set<string>();
  for(const [k,v] of data.reviews){
    check(door&&Array.isArray(k)&&k.length===3&&k.every(text)&&k[0]===door.id);
    const e=v as Entry;
    if("work" in e){
      check(e.work.id===k[1]&&k[2]===""&&Array.isArray(e.work.sources)&&Array.isArray(e.work.skipped));
      check(e.work.sources.every(p=>text(p.where)&&text(p.text))&&text(e.work.basis)&&count(e.work.created));
      work.add(e.work.id);
    }else check(k[1]===e.workId&&k[2]&&k[2]===e.result.target.id&&text(e.result.target.label)&&text(e.result.status));
  }
  for(const [k] of data.reviews)check(work.has(k[1]));
  let attempts:Attempt[]=[],cards:Card[]=[];
  for(const [k,v] of data.learning){
    if(k==="version")check(count(v as number));
    else if(k==="attempts"){check(Array.isArray(v));attempts=v}
    else{
      check(door&&Array.isArray(k)&&k.length===2&&k[0]==="deck"&&k[1]===door.id&&Array.isArray(v));
      cards=v;
    }
  }
  const answers=new Set(attempts.map(a=>a.id)),ids=new Set(cards.map(c=>c.id));
  check(answers.size===attempts.length&&ids.size===cards.length);
  // Attempts deliberately outlive replaced assignments and deleted review decks.
  for(const a of attempts)check(text(a.id)&&text(a.concept)&&count(a.time)&&text(a.grade));
  for(const c of cards)check(text(c.id)&&text(c.concept)&&text(c.question)&&text(c.evidence.text)&&
    (!c.work||work.has(c.work))&&(!c.session||door?.focus?.history.some(s=>s.id===c.session))&&
    (!c.parent||ids.has(c.parent))&&(!c.result||answers.has(c.result.id)));
  for(const [key,value] of data.local){
    check(text(key)&&allowed(key)&&text(value));
    if(key===storageKey)loadRun({getItem:()=>value,setItem:()=>{}});
    else if(key===preference)check(value==="true"||value==="false");
    else{
      const blocks=JSON.parse(value);
      check(Array.isArray(blocks)&&blocks.every((b,i)=>count(b.end)&&b.end>(blocks[i-1]?.end??0)&&
        labels.includes(b.label)&&sources.includes(b.source)&&[0,1,2].includes(b.match)));
    }
  }
}

async function digest(payload:string){
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}

export async function serialize(backup:Backup){
  validate(backup.data);
  const payload=encode(backup);
  return '{"sha256":"'+await digest(payload)+'","backup":'+payload+'}';
}

export async function parseBackup(file:string):Promise<Backup>{
  try{
    const {sha256,backup}=JSON.parse(file);
    check(backup.format==="after-hours"&&backup.version===1&&backup.schema===3&&
      text(backup.origin)&&count(backup.saved)&&Number.isFinite(new Date(backup.saved).getTime()));
    check(sha256===await digest(JSON.stringify(backup)));
    unpack(backup);
    encode(backup);
    validate(backup.data);
    return backup;
  }catch{throw Error("This file is damaged, incomplete or from an unsupported backup version. Nothing was imported.")}
}

export function forRestore(backup:Backup){
  const data=structuredClone(backup.data);
  const door=data.doors[0]?.[1] as RecordV1|undefined;
  const active=door?.focus?.active;
  if(active&&active.since!==null){
    active.banked=duration(active,backup.saved);
    active.since=null;
  }
  return data;
}

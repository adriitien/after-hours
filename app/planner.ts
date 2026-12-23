import { tableCriteria } from "./analysis-input.ts";
import type { RecordV1, Part } from "./import-model";
import type { Checkpoint } from "./checkpoints";

export const kinds = ["requirement","deliverable","constraint","criterion"] as const;
export type Task = {
  provenance?: "rule" | "table"; originalLabel?: string;
  id: string; label: string; kind: typeof kinds[number]; source: Part; quote: string;
  minutes: number; difficulty: number; after: string[]; score: number | null;
};
type Input = Pick<RecordV1,"brief"|"rubric"|"criteria"|"unit"|"due">;
const clean = (s:string) => s.replace(/\s+/g," ").trim();
export function supported(t:Task, r:Input) {
  return !!clean(t.quote) && clean(r[t.source].text).includes(clean(t.quote));
}

export function marks(quote:string, r:Input) {
  const matches = [...quote.matchAll(/(\d+(?:\.\d+)?)\s*(marks?\b|%)/gi)];
  if (matches.length !== 1 || (matches[0][2] === "%") !== (r.unit === "%")) return null;
  return Number(matches[0][1]);
}

// Extract candidate sentences only. Keep the original wording available for review.
export function extract(r:Input):Task[] {
  const table=tableCriteria(r);
  const tasks:Task[] = [...table];
  const labels = new Set<string>();
  for (const source of ["brief","rubric"] as const) {
    if(source==="rubric" && table.length) continue;
    const lines = r[source].text.split(/\n+|(?<=[.!?])\s+/).map(clean).filter(Boolean);
    for (const quote of new Set(lines)) {
      if(source==="brief" && /^(?:maximum|minimum)\s/i.test(quote) &&
        !/\b(words?|pages?|characters?|minutes?|seconds?|hours?|files?|slides?|length|size|duration|mb|gb|limit|submission|report)\b/i.test(quote)) continue;
      const kind = source === "rubric" ? "criterion" :
        /\b(limit|maximum|minimum|must not|only|deadline|due|no more|forbidden|at most|words|pages)\b/i.test(quote) ? "constraint" :
        /\b(submit|upload|deliver|provide|include|hand in|mandatory|saved artefacts|notebook)\b/i.test(quote) ? "deliverable" : "requirement";
      if (kind === "requirement" && lines.length > 1 &&
          !/\b(must|shall|should|required|implement|design|test|write|analyse|analyze|evaluate|compare|create|explain|build|calculate|derive|justify|develop|describe|discuss)\b/i.test(quote)) continue;
      const difficulty = kind === "constraint" ? 1 : /implement|analyse|evaluate|derive|design/i.test(quote) ? 3 : 2;
      const prefix = kind === "constraint" ? "Verify" : kind === "criterion" ? "Check work against" : "Complete";
      const label = prefix + " · " + quote;
      if (labels.has(label.toLowerCase())) continue;
      labels.add(label.toLowerCase());
      tasks.push({id:crypto.randomUUID(),kind,source,quote,label,difficulty,minutes:[0,15,40,90][difficulty],
        score:kind==="criterion" ? marks(quote,r) : null,after:[]});
    }
  }
  if(tasks.length>40) {
    function priority(t:Task) {
      if(t.kind==="criterion" && t.score!==null) return 5;
      if(/mandatory|must attend|\.zip|\.ipynb|saved artefacts|submit a|submission platform|due date|deadline|word limit/i.test(t.quote)) return 4;
      if(t.kind==="requirement" && /\b(implement|design|build|create|evaluate|compare|calculate|derive|write)\b/i.test(t.quote)) return 3.5;
      if(t.kind==="deliverable") return 3;
      if(t.kind==="constraint") return 2;
      return 1;
    }
    tasks.sort((a,b)=>priority(b)-priority(a));
  }
  const work = tasks.slice(0,40).filter(t=>t.kind==="requirement");
  for (const t of tasks.slice(0,40)) {
    if (t.kind==="criterion" || (t.kind==="deliverable" && /submit|upload/i.test(t.quote)))
      t.after = work.filter(w=>{
        if(work.length<=1) return true;
        const terms=t.quote.toLowerCase().match(/[a-z]{4,}/g)??[];
        const target=new Set(w.quote.toLowerCase().match(/[a-z]{4,}/g)??[]);
        return terms.some(word=>!["task","must","with","your","this","that","from","have","each","should","only","marks","score","implementation"].includes(word) && target.has(word));
      }).map(w=>w.id);
  }
  linkSubmission(tasks.slice(0,40));
  return tasks;
}

export function validate(tasks:Task[],r:Input,existing:Checkpoint[] = []) {
  if (!tasks.length) return "Add at least one checkpoint.";
  const ids = new Set(tasks.map(t=>t.id));
  const labels = new Set(existing.map(t=>clean(t.label).toLowerCase()));
  if (ids.size !== tasks.length) return "Duplicate checkpoint ID.";
  for (const t of tasks) {
    const label = clean(t.label).toLowerCase();
    if (!label || labels.has(label)) return "Give every checkpoint a unique name, including existing checkpoints.";
    labels.add(label);
    if (!supported(t,r)) return "Correct or remove unmatched quotes.";
    if (!Number.isSafeInteger(t.minutes) || t.minutes<1 || ![1,2,3].includes(t.difficulty) ||
      (t.score!==null && (!Number.isFinite(t.score) || t.score<0 || (r.unit==="%" && t.score>100))))
      return "Check minutes, difficulty and scores.";
    if (t.after.some(id=>!ids.has(id))) return "Missing prerequisite.";
  }
  const done = new Set<string>();
  while (done.size < ids.size) {
    const next = tasks.find(t=>!done.has(t.id) && t.after.every(id=>done.has(id)));
    if (!next) return "Circular dependencies. Remove a prerequisite.";
    done.add(next.id);
  }
  return "";
}

// Bounded search minimises weighted completion time with an extra late-work penalty.
export function order(tasks:Task[],due:string,now:number):Task[] {
  const budget = due ? (Date.parse(due)-now)/60000 : Infinity;
  // A bit per task keeps equivalent paths cheap to compare on long briefs.
  const bits=new Map(tasks.map((t,i)=>[t.id,1n << BigInt(i)]));
  const choices=tasks.map(t=>({
    task:t,bit:bits.get(t.id)!,weight:1+(t.score??0)+t.difficulty*2,
    needs:t.after.reduce((mask,id)=>mask | bits.get(id)!,0n)
  }));
  let beam=[{list:[] as Task[],done:0n,elapsed:0,cost:0,
    pending:choices.reduce((n,x)=>n+x.weight,0)}];
  for(let i=0;i<tasks.length;i++){
    const paths=beam.flatMap(s=>{
      const ready=choices.filter(x=>!(s.done & x.bit) && (s.done & x.needs)===x.needs);
      // Defer unlinked rubric reviews while practical work is ready, without
      // inventing a dependency on an unrelated task.
      const workReady=ready.some(x=>x.task.kind==="requirement");
      return ready.filter(x=>!workReady || x.task.provenance!=="table" || x.task.after.length>0).map(x=>{
        const elapsed=s.elapsed+x.task.minutes;
        const late=Math.max(0,elapsed-budget);
        return {s,x,elapsed,done:s.done|x.bit,
          cost:s.cost+s.pending*x.task.minutes+3*x.weight*late};
      });
    }).sort((a,b)=>a.cost-b.cost);
    const seen=new Set<bigint>();
    beam=[];
    for(const {s,x,elapsed,done,cost} of paths){
      if(seen.has(done)) continue;
      seen.add(done);
      beam.push({list:[...s.list,x.task],done,elapsed,cost,pending:s.pending-x.weight});
      if(beam.length===8) break;
    }
  }
  return beam[0]?.list ?? [];
}

export function accept(r:RecordV1,tasks:Task[],now:number):RecordV1 {
  const error = validate(tasks,r,r.plan);
  if (error || r.focus?.active || tasks.some(t=>r.plan?.some(p=>p.id===t.id))) throw Error(error || "Plan changed");
  const additions = order(tasks,r.due,now).map(t=>({id:t.id,label:clean(t.label),complete:false,
    detail:{...t,unit:r.unit}}));
  return {...r,revision:r.revision+1,plan:[...r.plan??[],...additions]};
}

// Link packaging and upload steps across excerpts. Never reverse an existing path.
function dependencyGraph(tasks:Task[]) {
  const byId=new Map(tasks.map(t=>[t.id,t]));
  function depends(task:Task, target:Task, seen=new Set<string>()):boolean {
    if(task===target) return true;
    if(seen.has(task.id)) return false;
    seen.add(task.id);
    return task.after.some(id=>{
      const parent=byId.get(id);
      return !!parent && depends(parent,target,seen);
    });
  }
  function before(first:Task,last:Task) {
    if(!depends(first,last) && !depends(last,first)) last.after.push(first.id);
  }
  return {depends,before};
}

export function linkSubmission(tasks:Task[]) {
  const {before}=dependencyGraph(tasks);
  const brief=tasks.filter(t=>t.source==="brief");
  const packages=brief.filter(t=>/\.zip\b|\bzip archive\b/i.test(t.quote));
  if(packages.length!==1) return;
  const archive=packages[0];
  for(const t of brief) {
    if(/\.ipynb\b|jupyter notebook|saved artefacts|training histories/i.test(t.quote)) before(t,archive);
    if(/(?:submit|upload|submission platform).*(?:portal|moodle)/i.test(t.quote)) before(archive,t);
  }
}

// Apply only during generation. Manual edits and accepted plans remain authoritative.
export function linkWorkStages(tasks:Task[]) {
  const work=tasks.filter(t=>t.source==="brief" && (t.kind==="requirement" || t.kind==="deliverable")
    && !/\.zip\b|submit|upload|portal|must attend|mandatory|\.ipynb|saved artefacts/i.test(t.quote));
  const setup=work.filter(t=>/^(?:build|create|implement|design)\b/i.test(t.label));
  const compare=work.filter(t=>/^(?:test|evaluate|compare|analyse|analyze)\b/i.test(t.label));
  const finalChecks=tasks.filter(t=>t.source==="rubric" && t.kind==="criterion" && t.provenance==="table");
  const archive=tasks.filter(t=>t.source==="brief" && /\.zip\b|\bzip archive\b/i.test(t.quote));
  const {depends:requires,before:add}=dependencyGraph(tasks);
  for(const t of compare) {
    const terms=t.label.toLowerCase().match(/[a-z]{3,}/g)??[];
    for(const prior of setup) {
      const words:string[]=prior.label.toLowerCase().match(/[a-z]{3,}/g)??[];
      if(terms.some(word=>!["the","and","for","with","from","using","all"].includes(word) && words.includes(word))) add(prior,t);
    }
  }
  // Associate each terminal action with the best matching rubric row.
  // Task numbers outrank word overlap. Unmatched checks use a final work item.
  const terminal=work.filter(w=>!work.some(x=>x!==w && requires(x,w)));
  const terms=(value:string)=>new Set((value.toLowerCase().match(/[a-z]{3,}/g)??[])
    .filter(w=>!["and","for","the","this","will","you","task","with","check","against","score","max"].includes(w)));
  const criteria=finalChecks.map(check=>({check,words:terms(check.quote),
    number:check.quote.match(/\btask\s+(\d+)\b/i)?.[1]}));
  for(const t of terminal) {
    const words=terms(t.label+" "+t.quote);
    const number=t.quote.match(/\btask\s+(\d+)\b/i)?.[1];
    let best:Task|undefined;
    let top=0;
    for(const c of criteria) {
      const score=(number && c.number===number?100:0)+[...c.words].filter(w=>words.has(w)).length;
      if(score>top){ best=c.check; top=score; }
    }
    if(best) add(t,best);
    else if(archive.length===1) add(t,archive[0]);
  }
  if(terminal.length===1) for(const check of finalChecks) if(!check.after.length) add(terminal[0],check);
  if(archive.length===1) for(const check of finalChecks) add(check,archive[0]);
}

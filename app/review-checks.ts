import {rank,words,type Result,type Target,type Work} from "./reviewer.ts";
import type {Checkpoint} from "./checkpoints";

export function checks(w:Work,items:Target[]){
  const vocabulary=new Set<string>();
  const flags=w.sources.flatMap(p=>{
    for(const token of words(p.text))vocabulary.add(token);
    const python=/\.py ·|\.ipynb · cell \d+ code ·/i.test(p.where);
    const found=[];
    for(const line of p.text.split("\n")){
      let hint="";
      if(/^\s*(<<<<<<< |>>>>>>> )/.test(line))hint="Check for unresolved merge conflicts.";
      else if(/\b(TODO|FIXME)\b|^\s*(raise NotImplementedError|throw new UnsupportedOperationException)/.test(line))
        hint="Confirm whether this still needs implementation.";
      else if(python&&/^\s*def\s+\w+\([^)]*=\s*(?:\[\]|\{\})/.test(line))
        hint="Mutable Python default. Test repeated calls for shared state.";
      else if(python&&/^\s*except\s*:/.test(line))
        hint="Bare exception handler. Check whether it masks unexpected errors.";
      else if(python&&/^\s*return\s+[^#]+\/\s*len\(/.test(line))
        hint="Check for an empty-input guard before dividing by length.";
      if(hint)found.push({where:p.where,text:line.trim()+" · "+hint});
    }
    return found;
  });
  const gaps=items.filter(t=>![...words(t.label)].some(token=>vocabulary.has(token)));
  return {flags,gaps};
}
export function suggest(plan:Checkpoint[],results:Result[]){
  const candidates=plan.filter(p=>!p.complete&&!p.detail?.after.some(id=>plan.some(q=>q.id===id&&!q.complete)));
  const priority=(p:Checkpoint)=>Math.max(0,...results.map(row=>{
    const risk=({"likely issue":4,partial:3,"missing evidence":2,"unable to assess":1} as Record<string,number>)[row.status]??0;
    const linked=row.target.id==="plan-"+p.id||rank(row.target.label,[{where:"",text:p.label}])[0].n>0;
    return linked?risk*(1+Math.log1p(Number(row.target.score)||0)):0;
  }));
  return candidates.sort((a,b)=>priority(b)-priority(a))[0];
}
export function difference(before:Result,after:Result){
  const scale=["likely issue","partial","supported"];
  const a=scale.indexOf(before.status),b=scale.indexOf(after.status);
  return a<0||b<0?"Check evidence":a===b?"Same assessment":b>a?"Possible improvement":"Possible regression";
}

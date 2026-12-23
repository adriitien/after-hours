import type {Exercise} from "./tutor-ai";
export type Attempt={
 id:string; concept:string; time:number; grade:string; assisted:boolean; disputed?:boolean;
};
export type Card=Exercise & {
 id:string; session?:string; checkpoint?:string; work?:string; style:string; hints:number; revealed:boolean;
 parent?:string; result?:{id:string;reply:string;feedback:string;mistake:string;grade:string};
};
export type Learning={version:number; attempts:Attempt[]; cards:Card[]};
export const key=(s:string)=>s.trim().replace(/\s+/g," ").toLowerCase();
export const day=86400000;

// BKT with fixed priors. Observation likelihoods differ for correct and wrong responses.
// Scheduling uses independent recall only, with a separate retry for assisted practice.
export function estimate(attempts:Attempt[],concept:string){
 let p=.25,streak=0,count=0,due=0,errors=0;
 for(const a of attempts){
   if(key(a.concept)!==key(concept)||a.disputed||a.grade==="uncertain")continue;
   const pass=a.grade==="correct";
   if(a.assisted){
     due=Math.min(due||Infinity,a.time+day);
     continue;
   }
   if(!pass){streak=0;errors++}
   else if(!count||a.time>=due){streak++;errors=0}
   // Repeated correct answers during the same interval cannot inflate mastery.
   else continue;
   const known=pass ? .9 : .1, unknown=pass ? .2 : .8;
   const posterior=p*known/(p*known+(1-p)*unknown);
   p=posterior+(1-posterior)*.08;
   count++;
   due=a.time+day*[1,1,3,7,14,30][Math.min(streak,5)];
 }
 const level=!count||p<.5?"Guided recall":p<.85||streak<2?"Explain reasoning":"Apply to a new case";
 return {p,count,due,errors,level};
}
export function profile(attempts:Attempt[]){
 const names=new Map(attempts.filter(a=>!a.disputed&&a.grade!=="uncertain").map(a=>[key(a.concept),a.concept]));
 return [...names.values()].map(concept=>({concept,...estimate(attempts,concept)})).sort((a,b)=>a.due-b.due||a.p-b.p);
}
export function recordAnswer(state:Learning,c:Card,result:NonNullable<Card["result"]>,time:number){
 if(c.result||state.attempts.some(a=>a.id===result.id))throw Error("Already answered.");
 const attempt={id:result.id,concept:c.concept,time,grade:result.grade,assisted:!!c.hints||c.revealed};
 return {...state,attempts:[...state.attempts,attempt],cards:state.cards.map(x=>x.id===c.id?{...c,result}:x)};
}

// Only surface a possible repeated misconception when independent mistakes share
// specific terms. This is lexical similarity, not proof of a shared cause.
export function repeatedMistake(cards:Card[],attempts:Attempt[],concept:string){
 const eligible=new Set(attempts.filter(a=>key(a.concept)===key(concept)&&!a.disputed&&!a.assisted&&
    ["incorrect","partial"].includes(a.grade)).map(a=>a.id));
 const errors=cards.flatMap(c=>c.result&&eligible.has(c.result.id)?[c.result.mistake]:[]);
 const terms=(s:string)=>new Set(s.toLowerCase().match(/[\p{L}]{5,}/gu)?.filter(t=>!["student","misconception","incorrect","believes","thinks","understand","confuses","misunderstanding"].includes(t)));
 for(const [i,message] of errors.entries()){
  const first=terms(message);
  if(errors.slice(i+1).some(other=>[...terms(other)].filter(t=>first.has(t)).length>=2))return message;
 }
}

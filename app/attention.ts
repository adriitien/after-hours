export const labels = ["work","research","unknown","idle","distraction","break"] as const;
export type Label = typeof labels[number];
export const sources = ["editor","office","study","reference","video","social","web","other","away","gap","approved","entertainment"] as const;
export type Source = typeof sources[number];
export type Block = {end:number; source:Source; match:number; label:Label; corrected?:boolean; learned?:boolean};
export type Report = {times:Record<Label,number>; longest:number; interruptions:number; corrections:number};
export type Model = {weights:number[]; yes:number; no:number};
export const productive = (label:Label)=>label==="work" || label==="research";

export function keywords(text:string) {
  const stop = new Set("the and for that this with your from have will should must using assignment task part question implement submit marks you are how into".split(" "));
  return [...new Set((text.toLowerCase().match(/[a-z0-9]{3,}|a\*/g)??[]).filter(w=>!stop.has(w)))].slice(0,48);
}
function features(b:Block) {
  return [...sources.map(s=>Number(b.source===s)),b.match/2];
}
// Online logistic regression. Only corrected binary observations train the model.
export function train(previous:Model|undefined, blocks:Block[]):Model {
  const model = structuredClone(previous??{weights:Array(sources.length+1).fill(0),yes:0,no:0});
  for(const b of blocks){
    if(!b.corrected || ["gap","away","other","approved"].includes(b.source) || (!productive(b.label)&&b.label!=="distraction"))continue;
    const y=Number(productive(b.label));
    const error=y-score(model,b);
    features(b).forEach((x,i)=>model.weights[i]+=0.45*error*x);
    if(y)model.yes++;else model.no++;
  }
  return model;
}
function score(model:Model,b:Block){
  return 1/(1+Math.exp(-features(b).reduce((v,x,i)=>v+x*model.weights[i],0)));
}
export function classify(source:Source,match:number,goal:string,model?:Model):Block {
  const b:Block={source,match,label:"unknown",end:0};
  if(source==="away") b.label="idle";
  else if(source==="approved") b.label="research";
  else if(source==="study") b.label="work";
  else if(source==="editor" && /code|test|implement|python|java|program|debug|algorithm|comp\d|notebook|script/i.test(goal)) b.label="work";
  else if(source==="office" && /report|essay|write|draft|excel|sheet|document|presentation|actl|word count/i.test(goal)) b.label="work";
  else if(match===2 || (match===1 && source==="reference")) b.label="research";
  else if((source==="social" || source==="entertainment") && !match)b.label="distraction";
  if(model && model.yes>=4 && model.no>=4 && !["other","gap","study","away","approved"].includes(source) && !match){
    const p=score(model,b);
    if(p>.82 || p<.18){
      b.label=p<.18?"distraction":source==="editor"||source==="office"?"work":"research";
      b.learned=true;
    }
  }
  return b;
}
export function extend(blocks:Block[],end:number,next?:Block):Block[]{
  const last=blocks.at(-1);
  if(end<=(last?.end??0))return blocks;
  const b=next??classify("gap",0,"");
  const merge=last && !last.corrected && last.source===b.source && last.match===b.match && last.label===b.label && last.learned===b.learned;
  return [...(merge?blocks.slice(0,-1):blocks),{...b,end}];
}
export function report(blocks:Block[],elapsed:number):Report {
  const times={work:0,research:0,unknown:0,idle:0,distraction:0,break:0};
  let start=0, streak=0,longest=0,interruptions=0,corrections=0,off=0,brief=0;
  function settle(){
    if(off<30000){
      times.distraction-=brief;
      times.unknown+=brief;
    }
    off=brief=0;
  }
  for(const b of extend(blocks,elapsed)){
    const length=Math.min(b.end,elapsed)-start;
    if(length<=0)continue;
    start+=length;
    times[b.label]+=length;
    streak=productive(b.label)?streak+length:0;
    longest=Math.max(longest,streak);
    if(b.label==="distraction"){
      if(off<180000 && off+length>=180000)interruptions++;
      off+=length;
      if(!b.corrected)brief+=length;
    }else settle();
    if(b.corrected)corrections++;
  }
  settle();
  return {times,longest,interruptions,corrections};
}
export function credit(r:Report){return r.times.work+r.times.research}
export function reminder(blocks:Block[],last:number,cooldown:number){
  const end=blocks.at(-1)?.end??0;
  let i=blocks.length;
  while(i && blocks[i-1].label==="distraction" && !blocks[i-1].corrected)i--;
  return end-(blocks[i-1]?.end??0)>=180000 && end-last>=cooldown;
}

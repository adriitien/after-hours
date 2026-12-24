import {emptyDraft,prepare} from "../app/import-model.ts";
import {transition} from "../app/focus.ts";
import {transition as demo,storageKey} from "../app/demo-state.ts";
import {basis} from "../app/reviewer.ts";

export function fixture(){
  const d=emptyDraft();
  d.title="Algorithms · 復習";
  d.course="COMP3411";
  d.brief={text:"Write code",filename:"brief.pdf",pages:[1],reviewed:true};
  d.rubric={text:"Explain time complexity",filename:"rubric.pdf",pages:[2],reviewed:true};
  d.criteria=[{label:"Complexity",page:"2",score:"5"}];
  let r=prepare(d,"logic-study",null,false);
  r.plan=[{id:"p",label:"Code",complete:false}];
  r=transition(r,{type:"start",monitored:true,id:"first",goal:"Code",checkpointId:"p"},100);
  r=transition(r,{type:"finish",id:"first",done:"Done",next:"Reflect",confirmed:true,
    blocks:[{source:"editor",label:"work",match:0,end:900000,corrected:true}]},900100);
  r=transition(r,{type:"start",monitored:true,id:"second",goal:"Reflect"},910000);
  r=transition(r,{type:"pause",id:"second"},916000);
  const passage={where:"test.py",text:"print(42)"};
  const work={id:"w",basis:basis(r),created:500,context:"",sources:[passage],skipped:[]};
  const result={session:"first",target:{label:"Complexity",id:"criterion-0"},status:"covered",
    reason:"ok",action:"Review",band:"high",work:passage};
  const card={id:"q",concept:"Complexity",evidence:passage,question:"How long?",answer:"Constant",
    session:"first",work:"w",checkpoint:"p",style:"Tutor",hints:0,revealed:false,
    hint:"Count",stronger:"Check calls",follow:"Why?",solution:"One call",
    result:{id:"a",grade:"correct",feedback:"Correct",reply:"Constant",mistake:"none"}};
  const attempts=[{id:"a",concept:"Complexity",time:910000,grade:"correct",assisted:false},
    {id:"older",concept:"Graphs",time:800000,grade:"partial",assisted:true}];
  return {format:"after-hours",version:1,schema:3,origin:"http://localhost:3000",saved:920000,
    data:{doors:[[r.doorId,r]],reviews:[[[r.id,"w",""],{work}],[[r.id,"w","criterion-0"],{workId:"w",result}]],
      learning:[["attempts",attempts],["version",2],[["deck",r.id],[card]]],
      local:[["after-hours-focus-second",JSON.stringify([{end:6000,source:"study",label:"work",match:0}])],
        [storageKey,JSON.stringify(demo(null,{type:"start",id:"demo",now:200}))],
        ["after-hours.hide-ai-restrictions","false"]]}};
}

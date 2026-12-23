import {useEffect,useRef,useState} from "react";
import {learning} from "./import-store";
import {basis,type Work} from "./reviewer";
import {generate,evaluate,explain,retrieve} from "./tutor-ai";
import {estimate,repeatedMistake,key,profile,recordAnswer,type Card,type Learning} from "./learning";
import type {RecordV1} from "./import-model";

const uid=()=>crypto.randomUUID();
const modes=["Session quiz","Tutor","Revision","Oral defence","Exam"];
export function TutorPanel({record,now,busy,setBusy,works}:{works:Work[];record:RecordV1;now:number;busy:boolean;setBusy:(b:boolean)=>void}){
 const [state,set]=useState<Learning>();
 const [workId,chooseWork]=useState("");
 const [sessionId,chooseSession]=useState("");
 useEffect(()=>{chooseSession("");ask("");change("Session quiz");show(undefined)},[record.focus?.history.at(-1)?.id]);
 const [mode,change]=useState(modes[0]);
 const [topic,ask]=useState("");
 const [selected,select]=useState("");
 const [reply,write]=useState("");
 const [note,report]=useState("");
 const [running,run]=useState("");
 const [lesson,show]=useState<Awaited<ReturnType<typeof explain>>>();
 const control=useRef<AbortController|null>(null);
 const history=record.focus?.history??[];
 const session=history.find(s=>s.id===sessionId)??history.at(-1);
 const work=works.find(w=>w.id===workId);
 useEffect(()=>{
  let live=true;
  function load(){
   learning(record).then(data=>{
    if(!live)return;
    set(data);
   }).catch(()=>{if(live)report("Could not load practice. Reload to retry.")});
  }
  function clear(){set(undefined);chooseWork("");show(undefined);write("");ask("");select("");load()}
  load();
  window.addEventListener("practice-clear",clear);
  return ()=>{live=false;control.current?.abort();window.removeEventListener("practice-clear",clear)};
 },[record]);
 const concepts=profile(state?.attempts??[]);
 const cards=state?.cards??[];
 const current=cards.find(c=>c.id===selected)??cards[0];
 const result=current?.result;
 const previous=cards.find(c=>session&&c.session===session.id);
 const target=topic.trim()||(mode==="Revision"?concepts[0]?.concept:previous?.concept)||"";
 const stats=estimate(state?.attempts??[],target);
 const related=cards.filter(c=>target&&key(c.concept)===key(target));
 const lastMistake=related.find(c=>c.result&&["incorrect","partial"].includes(c.result.grade)&&
    state?.attempts.some(a=>a.id===c.result?.id&&!a.disputed&&!a.assisted));
 async function save(data:Learning){
   const updated=await learning(record,data);
   set(updated);
 }
 async function task(label:string,fn:(signal:AbortSignal)=>Promise<void>){
  if(busy||control.current)return;
  const controller=new AbortController();
  control.current=controller;setBusy(true);run(label);report("");
  try{await fn(controller.signal)}
  catch(e){report(controller.signal.aborted?"Stopped. Saved questions are still available.":e instanceof TypeError?"Cannot reach local Ollama. Check local network permission and that Ollama is running.":e instanceof SyntaxError?"Invalid local response. Retry.":e instanceof Error?e.message:"Practice unavailable.")}
  finally{control.current=null;run("");setBusy(false)}
 }
 function open(id:string){select(id);write("");show(undefined)}
 async function add(c:Card){
  await save({...state!,cards:[c,...cards]});
  open(c.id);
 }
 function update(patch:Partial<Card>){
   return task("Saving",()=>save({...state!,cards:cards.map(c=>c===current?{...c,...patch}:c)}));
 }
 function create(){
  return task("Preparing with local Qwen",async signal=>{
   const s=mode==="Revision"?undefined:session;
   const rows=retrieve(record,s,work,target);
   if(mode==="Tutor"){
    show(await explain(rows,target,signal));return;
   }
   const style=mode+" · "+stats.level+(mode==="Oral defence"?" · Ask me to defend a design decision or demonstrate a trace.":mode==="Exam"?" · Use an unseen exam scenario.":"");
   const context=lastMistake?" Revisit this possible error with a different example: "+lastMistake.result!.mistake:"";
   const exercise=await generate(rows,target,style+context,signal);
   const known=concepts.find(x=>key(x.concept)===key(exercise.concept));
   if(known)exercise.concept=known.concept;
   signal.throwIfAborted();
   await add({...exercise,id:uid(),session:s?.id,checkpoint:s?.checkpointId,work:work?.id,style,hints:0,revealed:false});
  });
 }
 function submit(){
  return task("Checking reasoning locally",async signal=>{
   const v=await evaluate(current,reply.trim(),!!current.parent,signal);
   signal.throwIfAborted();
   await save(recordAnswer(state!,current,{...v,id:uid(),reply:reply.trim()},Date.now()));
   write("");
  });
 }
 function repeat(c:Card,follow=false){
  return task("Saving",()=>add({...c,id:uid(),result:undefined,hints:0,revealed:false,
    ...(follow?{parent:c.id,style:"Follow-up · "+c.style,question:c.follow,answer:c.solution,
     hint:"What principle from the first question still applies?",stronger:"Trace one example step by step. What changes, and what stays the same?"}:{})}));
 }
 return <details id="practice" className="tutor">
  <summary>Study desk · {concepts.filter(x=>x.due<=now).length} due for recall</summary>
  <p>Optional practice · No checkpoint or door changes. Qwen runs locally on request and can take several minutes. Check its reasoning against the source.</p>
  {note&&<p role="alert">{note}</p>}
  {running&&<p role="status">{running}… {running!=="Saving"&&<button onClick={()=>control.current?.abort()}>Stop tutoring</button>}</p>}
  {state&&<fieldset disabled={busy}>
   <div className="fields">
    <label>Practice mode<select value={mode} onChange={e=>{change(e.target.value);show(undefined);ask("")}}>{modes.map(m=><option key={m}>{m}</option>)}</select></label>
    {history.length>0&&mode!=="Revision"&&<label>Completed session<select value={session?.id} onChange={e=>chooseSession(e.target.value)}>
     {[...history].reverse().map(s=><option key={s.id} value={s.id}>{new Date(s.finished).toLocaleString()} · {s.goal}</option>)}</select></label>}
    <label>Include saved work<select value={workId} onChange={e=>chooseWork(e.target.value)}>
     <option value="">No work selected</option>{works.map((w,i)=><option key={w.id} value={w.id}>Revision {works.length-i} · {new Date(w.created).toLocaleString()}{w.basis!==basis(record)?" · earlier brief":""}</option>)}
    </select></label>
    <label>{mode==="Tutor"?"Ask about your material":"Concept (optional)"}<input maxLength={250} value={topic} onChange={e=>ask(e.target.value)} placeholder={mode==="Revision"?concepts[0]?.concept:"Use the selected material"}/></label>
   </div>
   {mode==="Revision"&&target&&<p>{target} · {stats.level} {lastMistake&&"· Revisit a previous error"}</p>}
   <button className="action" disabled={mode==="Tutor"&&!topic.trim()||mode==="Session quiz"&&!session} onClick={create}>{mode==="Tutor"?"Explain with Qwen":"Generate question"}</button>
   {mode==="Session quiz"&&!session&&<small>Finish a focus session first or choose another mode.</small>}
   {lesson&&<article><p className="document">{lesson.explanation}</p><strong>{lesson.evidence.where}</strong><p className="document">{lesson.evidence.text}</p></article>}
   {current&&mode!=="Tutor"&&<article>
    <label>Saved practice<select value={current.id} onChange={e=>open(e.target.value)}>{cards.map((c,i)=><option value={c.id} key={c.id}>{cards.length-i} · {c.concept} · {c.result?.grade??"Open"}</option>)}</select></label>
    <small>{current.style} · {history.find(s=>s.id===current.session)?.goal} {current.work&&"· Revision "+(works.length-works.findIndex(w=>w.id===current.work))}</small>
    <h3>{current.question}</h3>
    {current.hints>=1&&<p>Hint 1 · {current.hint}</p>}
    {current.hints>=2&&<p>Hint 2 · {current.stronger}</p>}
    {!result&&<>
     <label>Profile concept · edit or match an existing name before grading<input list="known-concepts" maxLength={80} key={current.id+current.concept} defaultValue={current.concept} onBlur={e=>{
       const concept=e.target.value.trim();
       if(concept&&concept!==current.concept)void update({concept});
       else e.target.value=current.concept;
     }}/></label>
     <datalist id="known-concepts">{concepts.map(x=><option key={x.concept}>{x.concept}</option>)}</datalist>
     <label>Your reasoning<textarea maxLength={1200} rows={4} value={reply} onChange={e=>write(e.target.value)}/></label>
     <button className="action" disabled={!reply.trim()} onClick={submit}>Check answer</button>
     {!current.revealed&&(current.hints<2?<button onClick={()=>update({hints:current.hints+1})}>Next hint</button>:<button onClick={()=>update({revealed:true})}>Reveal explanation</button>)}
    </>}
    {!!(current.hints||current.revealed)&&<p>Assisted practice · excluded from mastery</p>}
    {result&&<>
     <p>Your answer · {result.reply}</p><strong>Qwen · {result.grade}</strong><p>{result.feedback}</p>
     {["incorrect","partial"].includes(result.grade)&&result.mistake.toLowerCase()!=="none"&&<p>Possible misconception · {result.mistake}</p>}
     {state.attempts.find(a=>a.id===result.id)?.disputed?<small>Excluded from profile</small>:
      <button onClick={()=>task("Saving",()=>save({...state,attempts:state.attempts.map(a=>a.id===result.id?{...a,disputed:true}:a)}))}>Dispute assessment</button>}
    </>}
    {(current.revealed||result)&&<>
     <p>Suggested answer · {current.answer}</p>
     <strong>{current.evidence.where}</strong><p className="document">{current.evidence.text}</p>
     {!current.parent&&<button className="action" onClick={()=>repeat(current,true)}>Try follow-up</button>}
     <button onClick={()=>repeat(current)}>Practise again</button>
    </>}
   </article>}
   <h3>Recall across assignments</h3>
   <small>Experimental estimates from independent responses. Uncertain and disputed grades are excluded. Concept names and outcomes stay in this browser after replacement.</small>
   {concepts.map(x=>{
    const linked=cards.filter(c=>key(c.concept)===key(x.concept));
    const recurring=repeatedMistake(linked,state.attempts,x.concept);
    const neighbours=[...new Set(cards.filter(c=>c.session&&linked.some(l=>l.session===c.session)&&key(c.concept)!==key(x.concept)).map(c=>c.concept))];
    return <article key={x.concept}>
     <strong>{x.concept}</strong> · {x.count?Math.round(x.p*100)+"% estimated mastery":"Awaiting independent recall"}
     <p>{x.level} · {x.due<=now?"Due now":new Date(x.due).toLocaleDateString()} · {x.count} scored observation{x.count===1?"":"s"}</p>
     {x.errors>=2&&recurring&&<p>Possible recurring misconception · {recurring}</p>}
     {x.errors>=2&&<p>Repeated difficulty · {x.errors} missed attempts</p>}
     {neighbours.length>0&&<p>Studied together · {neighbours.join(", ")}</p>}
     <button onClick={()=>{change("Revision");ask(x.concept);document.getElementById("practice")?.scrollIntoView()}}>Choose for revision</button>
     {linked[0]&&<button onClick={()=>{change("Revision");ask(x.concept);repeat(linked[0])}}>Recall saved question</button>}
    </article>
   })}
   {!!(cards.length||state.attempts.length)&&<button onClick={()=>{if(confirm("Erase all learning history and practice cards across assignments?"))void task("Saving",async()=>{await save({...state,attempts:[],cards:[]});open("");ask("")})}}>Clear learning profile</button>}
  </fieldset>}
 </details>
}

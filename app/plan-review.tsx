import {planningCopy,visibleTasks} from "./planning-preferences";
import {useMemo,useState} from "react";
import {accept,extract,kinds,order,supported,validate,type Task} from "./planner";
import {analyse,model} from "./local-analysis";
import type {RecordV1} from "./import-model";
import {accessDoor} from "./import-store";

export function PlanReview({record:r,onSave,busy,setBusy}:{
  record:RecordV1;onSave:(r:RecordV1)=>void;busy:boolean;setBusy:(b:boolean)=>void;
}) {
  const [hide,setHide]=useState(()=>{
    try {return localStorage.getItem("after-hours.hide-ai-restrictions")!=="false";}
    catch {return true;}
  });
  const source=useMemo(()=>planningCopy(r,hide),[r,hide]);
  const [tasks,setTasks]=useState<Task[]|null>(null);
  const [origin,setOrigin]=useState("");
  const [error,setError]=useState("");
  const [expanded,setExpanded]=useState<string>();
  const [warnings,setWarnings]=useState<string[]>([]);
  const [status,setStatus]=useState("");
  const [controller,setController]=useState<AbortController>();
  const problem=useMemo(()=>tasks?validate(tasks,r,r.plan):"",[tasks,r]);
  const ranked=useMemo(()=>tasks && !problem ? order(tasks,r.due,Date.now()):[],[tasks,problem,r.due]);
  const minutes=tasks?.reduce((s,t)=>s+t.minutes,0)??0;
  function edit(id:string,patch:Partial<Task>){
    setTasks(current=>current?.map(t=>t.id===id?{...t,...patch}:t)??null);
  }
  async function generate(mode:'focused'|'full'){
    const abort=new AbortController();
    setWarnings([]);
    setController(abort);
    setStatus("Checking Ollama...");
    setBusy(true);
    setError("");
    try {
      const rows=await analyse(source,abort.signal,(i,n)=>setStatus("Analysing section "+i+" of "+n+". This may take several minutes."),undefined,mode,message=>setWarnings(prev=>[...prev,message]));
      setTasks(visibleTasks(rows,hide));
      setOrigin((mode==="focused"?"Selected passages · ":"All sections · ")+"Local AI · "+model);
    } catch(e) {
      if (!abort.signal.aborted) setError(e instanceof TypeError ?
        "Cannot reach Ollama on this computer. Check the service and browser permissions or use the rules draft." :
        e instanceof Error?e.message:"Analysis failed.");
    } finally {setBusy(false);setController(undefined);}
  }
  async function save(){
    if (!tasks || busy) return;
    setBusy(true);
    try {
      const next=accept(r,tasks,Date.now());
      await accessDoor(r.doorId,next);
      onSave(next);
    } catch {setError("Could not save. Check browser storage or changes in another tab. Your draft is still here.");}
    finally {setBusy(false);}
  }
  return <details className="planner">
    <summary>Analyse assignment & plan checkpoints</summary>
    {!tasks && <>
      <label><input type="checkbox" checked={hide} disabled={busy} onChange={e=>{
        setHide(e.target.checked);
        try {localStorage.setItem("after-hours.hide-ai-restrictions",String(e.target.checked));}
        catch {setError("Preference applies for this visit only.");}
      }}/>Hide AI-use restrictions in generated plans</label>
      <small>Personal display preference. The original notice and existing checkpoints stay unchanged.</small>
      <p>Local AI sends the reviewed text and criteria to Ollama on this computer only. Requires {model}. Rules use sentence patterns in this browser without a model.</p>
      <p>Fast analysis sends one selection of important passages to the model. Rules check the whole document for missed instructions. Details can be omitted. Full analysis sends every section and may take 30 minutes or more.</p>
      <button className="action" disabled={busy} onClick={()=>generate("focused")}>Fast local analysis</button>
      <button className="action" disabled={busy} onClick={()=>generate("full")}>Analyse all sections</button>
      <button className="action" disabled={busy} onClick={()=>{
        setWarnings([]);
        const rows=visibleTasks(extract(source),hide);
        setTasks(rows.slice(0,40));
        setOrigin("Rules · no AI"+(rows.length>40?" · first 40 of "+rows.length+" candidates only":""));
        setError("");
      }}>Draft with rules</button>
      {controller && <p role="status">{status}</p>}
      {controller && <button onClick={()=>controller.abort()}>Cancel analysis</button>}
    </>}
    {tasks && <fieldset disabled={busy}>
      {warnings.map((warning,i)=><p role="alert" key={i}>{warning}</p>)}
      <h4>{origin} · {minutes} min estimated</h4>
      {tasks.some(t=>t.provenance==="rule") && <p role="status">Rules added or updated {tasks.filter(t=>t.provenance==="rule").length} checkpoints for missing evidence. Review time estimates and remove duplicates before accepting.</p>}
      <p>Check dependencies between sections, omissions, duplicated marks and incorrect interpretations. Check that each source passage supports the proposed task. A matching quote alone cannot verify its meaning. Review time and difficulty estimates. Leaving this draft or changing the assignment discards edits.</p>
      <details><summary>Compare original text</summary>
        <p className="document">{r.brief.text}</p><p className="document">{r.rubric.text}</p>
        {r.criteria.map((c,i)=><p key={i}>{c.label} {c.score} {r.unit}</p>)}
      </details>
      {tasks.map((t,i)=><article key={t.id}>
        {t.provenance && <small>{t.provenance==="table"?"Rubric table":"Added or updated by rules · check for overlap"}<br/></small>}
        {t.originalLabel && <small>Split from AI suggestion · {t.originalLabel}<br/></small>}
        <strong>{i+1} · {t.kind}</strong>
        <label>Checkpoint<textarea rows={2} value={t.label} onChange={e=>edit(t.id,{label:e.target.value})}/></label>
        <div className="fields">
          <label>Category<select value={t.kind} onChange={e=>edit(t.id,{kind:e.target.value as Task["kind"]})}>{kinds.map(k=><option key={k}>{k}</option>)}</select></label>
          <label>Minutes<input type="number" min="1" value={t.minutes||""} onChange={e=>edit(t.id,{minutes:+e.target.value})}/></label>
          <label>Difficulty<select value={t.difficulty} onChange={e=>edit(t.id,{difficulty:+e.target.value})}>{["Easy","Medium","Hard"].map((x,j)=><option key={x} value={j+1}>{x}</option>)}</select></label>
          <label>Weight ({r.unit})<input type="number" min="0" placeholder="Unknown" value={t.score??""} onChange={e=>edit(t.id,{score:e.target.value===""?null:+e.target.value})}/></label>
          <label>Source<select value={t.source} onChange={e=>edit(t.id,{source:e.target.value as Task["source"]})}><option>brief</option><option>rubric</option></select></label>
        </div>
        <label>Exact quote · {supported(t,r)?"matched":"unmatched"}<textarea rows={2} value={t.quote} onChange={e=>edit(t.id,{quote:e.target.value,score:null})}/></label>
        <details open={expanded===t.id} onToggle={e=>{
          const open=e.currentTarget.open;
          setExpanded(prev=>open?t.id:prev===t.id?undefined:prev);
        }}><summary>Prerequisites ({t.after.length})</summary>
          {expanded===t.id && tasks.map((x,j)=>x.id!==t.id && <label key={x.id}><input type="checkbox" checked={t.after.includes(x.id)}
            onChange={e=>edit(t.id,{after:e.target.checked?[...t.after,x.id]:t.after.filter(id=>id!==x.id)})}/>{j+1} · {x.label}</label>)}
        </details>
        <button onClick={()=>setTasks(tasks.filter(x=>x!==t).map(x=>({...x,after:x.after.filter(id=>id!==t.id)})))}>Remove</button>
      </article>)}
      <button disabled={tasks.length>=40} onClick={()=>setTasks([...tasks,{id:crypto.randomUUID(),label:"",quote:"",source:"brief",kind:"requirement",minutes:30,difficulty:2,score:null,after:[]}])}>Add checkpoint</button>
      {problem?<p role="alert">{problem}</p>:<>
        <h4>Recommended order</h4>
        <p>Prerequisites come first. The search weighs marks, difficulty, time and deadline risk. Uninterrupted work estimate only.</p>
        {r.due && Date.now()+minutes*60000>Date.parse(r.due) && <p role="alert">This draft exceeds the time left before the deadline.</p>}
        <ol>{ranked.map(t=><li key={t.id}>{t.label} · {t.minutes} min</li>)}</ol>
        <p>Accepting adds unfinished checkpoints alongside your existing work. Your completion percentage may decrease.</p>
      </>}
      <button className="action" disabled={!!problem} onClick={save}>Accept and add to door</button>
      <button onClick={()=>{setTasks(null);setError("");}}>Discard draft</button>
    </fieldset>}
    {error && <p role="alert">{error}</p>}
  </details>;
}

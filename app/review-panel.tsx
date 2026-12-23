import {useEffect,useMemo,useRef,useState} from "react";
import {journal,type Entry} from "./import-store";
import type {RecordV1} from "./import-model";
import {basis,review,targets,type Work,type Target,type Result} from "./reviewer";
import {checks,difference} from "./review-checks";
import {importWork} from "./work-import";

function results(entries:Entry[],work?:Work){
  return entries.flatMap(e=>"result" in e && e.workId===work?.id?[e.result]:[]);
}
export function ReviewPanel({record,busy,setBusy,onResults,onHistory,onLibrary}:{
  onLibrary:(library:{id:string;works:Work[]})=>void;
  record:RecordV1;busy:boolean;setBusy:(v:boolean)=>void;onResults:(rows:Result[])=>void;onHistory:(rows:Result[])=>void
}){
  const [entries,setEntries]=useState<Entry[]>([]);
  const [selected,select]=useState("");
  const [target,choose]=useState("");
  const [draft,stage]=useState<Work>();
  const [message,report]=useState("");
  const [running,setRunning]=useState("");
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>{
    let live=true;
    journal(record).then(rows=>{if(live)setEntries(rows)}).catch(()=>report("Cannot load reviews. Reload to retry."));
    return ()=>{live=false;controller.current?.abort()};
  },[record.id]);
  const versions=useMemo(()=>entries.flatMap(e=>"work" in e?[e.work]:[]).sort((a,b)=>b.created-a.created),[entries]);
  useEffect(()=>onLibrary({id:record.id,works:versions}),[record.id,versions,onLibrary]);
  const work=versions.find(w=>w.id===selected)??versions[0];
  const previous=versions[versions.indexOf(work)+1];
  const items=useMemo(()=>targets(record),[record]);
  const current=basis(record);
  const rows=results(entries,work);
  const prior=previous?.basis===work?.basis?results(entries,previous):[];
  const quick=useMemo(()=>work?checks(work,items):null,[work,items]);
  useEffect(()=>{
    onHistory(entries.flatMap(e=>"result" in e&&e.result.session?[e.result]:[]));
    const latest=versions[0];
    onResults(latest?.basis===current?results(entries,latest).filter(row=>items.some(i=>i.id===row.target.id&&i.label===row.target.label)):[]);
  },[entries,versions,items,current,onResults,onHistory]);
  const todo=items.filter(t=>!rows.some(v=>v.target.id===t.id));
  const focused=todo.find(t=>t.id===target)??todo[0];
  async function run(fn:()=>Promise<void>){
    setBusy(true);report("");
    try{await fn()}catch(err){
      report(controller.current?.signal.aborted?"Stopped. Saved items are retained.":err instanceof SyntaxError?"Unreadable notebook or model response.":err instanceof Error?err.message:"Review unavailable.");
    }finally{setBusy(false);setRunning("");controller.current=null}
  }
  async function append(entry:Entry){
    await journal(record,entry);
    setEntries(old=>[...old,entry]);
  }
  function analyse(list:Target[]){
    return run(async()=>{
      const control=new AbortController();
      controller.current=control;
      for(const [index,item] of list.entries()){
        setRunning((index+1)+" / "+list.length+" · "+item.label);
        const result=await review(record,work,item,control.signal);
        control.signal.throwIfAborted();
        await append({workId:work.id,result:{...result,session:record.focus?.active?.id}});
      }
      report("Review saved. Check the excerpts before acting.");
    });
  }
  return <details className="review">
    <summary>Review my work · {versions.length} saved revisions</summary>
    <p>Choose a complete revision. Code, Markdown, text, searchable PDF, notebook cells and ZIP files stay in this browser. Outputs and images are omitted. Nothing runs. Remove secrets before saving.</p>
    <fieldset disabled={busy}>
      <label>Import work · up to 20 MB<input type="file" multiple onChange={e=>{
        const files=Array.from(e.target.files??[]);e.target.value="";
        if(files.length)void run(async()=>{
          stage(undefined);
          stage({...await importWork(files),id:crypto.randomUUID(),created:Date.now(),basis:current,context:""});
        });
      }}/></label>
      {draft&&<>
        <p>{draft.sources.length} passages · {draft.skipped.length} skipped</p>
        <details><summary>Inspect extracted work and omissions</summary>
          {draft.skipped.map((s,i)=><p key={i}>Skipped · {s}</p>)}
          {draft.sources.map((s,i)=><p className="document" key={i}>{s.where}{"\n"}{s.text}</p>)}
        </details>
        <label>Optional previous example or tutor feedback for local AI
          <textarea maxLength={700} value={draft.context} onChange={e=>stage({...draft,context:e.target.value})}/>
        </label>
        <button className="action" onClick={()=>run(async()=>{
          await append({work:draft});select(draft.id);stage(undefined);
        })}>Save as new revision</button>
        <button onClick={()=>stage(undefined)}>Discard import</button>
      </>}
      {work&&quick&&<>
        <label>Review history<select value={work.id} onChange={e=>select(e.target.value)}>
          {versions.map((w,i)=><option key={w.id} value={w.id}>Revision {versions.length-i} · {new Date(w.created).toLocaleString()}</option>)}
        </select></label>
        <details><summary>Saved work · {work.sources.length} passages · {work.skipped.length} skipped</summary>
          {work.skipped.map((s,i)=><p key={i}>Skipped · {s}</p>)}
          {work.context&&<p>Previous feedback · {work.context}</p>}
          {work.sources.map((s,i)=><p className="document" key={i}>{s.where}{"\n"}{s.text}</p>)}
        </details>
        {work.basis!==current?<p>Assignment changed. Import a new revision to use the current requirements.</p>:<>
          <h4>Quick checks · offline</h4>
          <p>{quick.flags.length} static warnings. Check surrounding code and verify keyword gaps manually.</p>
          {quick.flags.map((f,i)=><p key={i}>{f.where} · {f.text}</p>)}
          {quick.gaps.map(t=><p key={t.id}>No keyword match · {t.label}</p>)}
          {!items.length?<p>Add criteria or checkpoints to enable AI review.</p>:focused?<>
            <p>Local Ollama receives selected excerpts and optional feedback. Allow several minutes per item. Each result saves separately. Full review covers listed items and can miss other requirements.</p>
            <label>Remaining items<select value={focused.id} onChange={e=>choose(e.target.value)}>
              {todo.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}
            </select></label>
            <button className="action" onClick={()=>analyse([focused])}>Review selected item</button>
            <button className="action" onClick={()=>analyse(todo)}>{rows.length?"Resume":"Start"} full review ({todo.length})</button>
          </>:<p>All listed items reviewed.</p>}
        </>}
        {!!rows.length&&<p>AI estimates have limited confidence. Verify citations and grade bands. Changes compare the previous revision under the same brief and rubric.</p>}
        {rows.map(row=>{
          const old=prior.find(p=>p.target.id===row.target.id&&p.target.label===row.target.label);
          return <article key={row.target.id}>
            <h4>{row.target.label} · {row.status}</h4>
            <strong>Estimated band · {row.band}{row.target.score&&" · worth "+row.target.score+" "+JSON.parse(work.basis)[3]}</strong>
            <p>{row.reason}</p><p>Next step · {row.action}</p>
            {old&&<p>{difference(old,row)} · previously {old.status} ({old.band}) — {old.reason}</p>}
            {[row.rule,row.work].map((p,i)=>p&&<details key={i}><summary>{p.where}</summary><p className="document">{p.text}</p></details>)}
          </article>;
        })}
        <button onClick={()=>{if(confirm("Delete all saved work and reviews including practice cards for this assignment? Concept names and recall statistics stay."))void run(async()=>{
          await journal(record,undefined,true);setEntries([]);window.dispatchEvent(new Event("practice-clear"));
        })}}>Delete review history</button>
      </>}
    </fieldset>
    {running&&<p role="status">Reviewing {running} <button onClick={()=>controller.current?.abort()}>Stop</button></p>}
    {message&&<p role="status">{message}</p>}
  </details>;
}

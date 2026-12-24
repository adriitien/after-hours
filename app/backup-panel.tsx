import {useRef,useState} from "react";
import {parseBackup,type Backup} from "./backup";
import {exportSave,restoreSave} from "./backup-store";
import type {RecordV1} from "./import-model";

export function BackupPanel(){
  const [origin,setOrigin]=useState("");
  const dialog=useRef<HTMLDialogElement>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [preview,setPreview]=useState<Backup>();
  const [restored,setRestored]=useState(false);
  const door=preview?.data.doors[0]?.[1] as RecordV1|undefined;
  async function run(action:()=>Promise<void>){
    setBusy(true);setMessage("");
    try{await action()}
    catch(e){setMessage(e instanceof Error?e.message:"Could not access saved progress.")}
    finally{setBusy(false)}
  }
  async function save(){
    const file=await exportSave();
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([file],{type:"application/json"}));
    link.download="After-Hours-"+new Date().toISOString().replace(/[:.]/g,"-")+".json";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    setMessage("Backup prepared. Check your downloads before switching profiles.");
  }
  return <div className="backups">
    <button className="backup-link" onClick={()=>{
      setPreview(undefined);setMessage("");setOrigin(location.origin);dialog.current?.showModal();
    }}>Backup and restore</button>
    <dialog ref={dialog} aria-labelledby="backup-title" onCancel={e=>{if(busy||restored)e.preventDefault()}}>
      <h2 id="backup-title">Backup and restore</h2>
      {restored?<><p role="status">Restore verified. Reopen the hallway to load your saves.</p>
        <button className="action" onClick={()=>location.reload()}>Reopen hallway</button></>:
        <fieldset disabled={busy}>
          <p>Close other After Hours tabs first. Save any edits and pause your session. Backups contain unencrypted assignment text, work and study history. Keep the file private.</p>
          <p>Current location · {origin}</p>
          <button className="action" onClick={()=>void run(save)}>Download backup</button>
          <hr/>
          <p>Restore your own backup into an empty profile. Different saves will never be overwritten.</p>
          <label>Choose backup<input type="file" accept=".json,application/json" onChange={e=>{
            const file=e.target.files?.[0];e.target.value="";
            setPreview(undefined);
            if(file)void run(async()=>setPreview(await parseBackup(await file.text())));
          }}/></label>
          {preview&&<section>
            <h3>{door?.title??"Saved progress"}</h3>
            <p>{new Date(preview.saved).toLocaleString()} · {preview.origin}</p>
            <p>{preview.data.doors.length} assignments · {door?.plan?.length??0} checkpoints · {door?.focus?.history.length??0} completed sessions · {preview.data.reviews.length} work and review records · {preview.data.learning.length} learning records</p>
            {door?.focus?.active&&<p>Your session will open paused. Monitoring stays off.</p>}
            <button className="action" onClick={()=>void run(async()=>{
              await restoreSave(preview);setRestored(true);
            })}>Restore backup</button>
          </section>}
          {message&&<p role="status">{message}</p>}
          <button className="backup-link" onClick={()=>{setPreview(undefined);dialog.current?.close()}}>Close</button>
        </fieldset>}
    </dialog>
  </div>;
}

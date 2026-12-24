import {desktop} from "./desktop-session";
import {useMonitor,Summary,readBlocks} from "./monitor";
import {suggest} from "./review-checks";
import { progress } from "./checkpoints";
import { useState } from "react";
import { duration, totals, transition, type FocusAction } from "./focus";
import type { RecordV1 } from "./import-model";
import { accessDoor } from "./import-store";

function clock(ms: number) {
  return Math.floor(ms / 60000) + ":" + String(Math.floor(ms / 1000) % 60).padStart(2, "0");
}

export function FocusPanel({reviews,results,record, now, onSave, busy, setBusy}: {
  reviews:import("./reviewer").Result[];
  results:import("./reviewer").Result[];
  record: RecordV1; now: number; onSave: (record: RecordV1) => void;
  busy: boolean; setBusy: (value: boolean) => void;
}) {
  const plan = record.plan ?? [];
  const ready = results.length ? suggest(plan,results) : plan.find(t=>!t.complete && t.detail && t.detail.after.every(id=>!plan.some(x=>x.id===id && !x.complete)));
  const {count, percent} = progress(plan);
  const [label, setLabel] = useState("");
  const exists = (value: string) => plan.some(item => item.label.toLowerCase() === value.trim().toLowerCase());
  const available = record.criteria.filter(c => !exists(c.label));
  function add(labels: string[]) {
    const items = labels.map(label => ({label, id: crypto.randomUUID(), complete: false}));
    return apply({type:"plan", action:{type:"add", items}});
  }
  const active = record.focus?.active;
  const history = record.focus?.history ?? [];
  const last = history.at(-1);
  const [monitor,setMonitor]=useState(false);
  const [cooldown,setCooldown]=useState(5);
  const monitoring=useMonitor(record,now,()=>{
    if(active && !busy)void apply({type:"pause",id:active.id});
    else setError("Monitoring stopped. Pause the timer when the current operation finishes.");
  });
  const total = totals(record.focus, now,monitoring.live);
  const [goal, setGoal] = useState(last?.next ?? "");
  const [done, setDone] = useState("");
  const [next, setNext] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");

  async function apply(action: FocusAction) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if(action.type==="start" && monitor)action={...action,monitored:true,cooldown:cooldown*60000};
      if(active?.monitored && (action.type==="finish"||action.type==="pause")){
        monitoring.stop();
        if(action.type==="finish")action={...action,blocks:readBlocks(active.id)};
      }
      const updated = transition(record, action, Date.now());
      if (updated === record) return;
      await accessDoor(record.doorId, updated);
      onSave(updated);
      if(active?.monitored && (action.type==="pause" || action.type==="finish"))monitoring.signal(active.id);
      if(action.type==="start")setMonitor(false);
      if((action.type==="start" || (action.type==="resume" && !desktop())) && updated.focus?.active?.monitored)monitoring.connect(updated.focus.active);
      if(action.type==="finish" && active?.monitored)monitoring.finish(active.id);
      if (action.type === "plan" && action.action.type === "add" && action.action.items.some(item => item.label === label)) setLabel("");
      if (action.type === "finish") {
        setGoal(next.trim());
        setDone("");
        setNext("");
        setConfirmed(false);
      }
    } catch {
      setError("Could not save. Check browser storage and try again. If another tab changed the assignment, copy any notes before reloading.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="focus">
    {monitoring.controls}
    <fieldset disabled={busy}>
    {!active && <div className="attention">
      <label><input type="checkbox" checked={monitor} onChange={e=>setMonitor(e.target.checked)}/>Monitor this session</label>
      {monitor && <>
        <p>Uses the Windows helper and Chrome extension on localhost port 3000. Active app categories, idle time and active tab title matches stay local. No titles or URLs saved. Close this tab to stop monitoring. Reconnect after a reload.</p>
        <p>Work and research earn light. Review uncertain time before finishing. A reminder appears after three minutes away.</p>
        {monitoring.preferences}
        <label>Repeat reminders every <select value={cooldown} onChange={e=>setCooldown(Number(e.target.value))}>
          {[3,5,10,15].map(x=><option key={x} value={x}>{x} minutes</option>)}
        </select></label>
      </>}
      {history.some(h=>h.attention) && <details><summary>Focus privacy and learning</summary>
        <p>{record.focus?.model?.yes??0} productive and {record.focus?.model?.no??0} distraction examples. Personal estimates require four of each. Clear summaries and model without changing earned light or notes.</p>
        <button className="action" onClick={()=>{if(confirm("Erase focus summaries and the personal model for this assignment?"))void apply({type:"clearAttention"})}}>Clear monitoring data</button>
      </details>}
    </div>}
    <div className="session-head">
      <h3>{active ? active.since === null ? "Paused" : "In focus" : "Plan a focus session"}</h3>
      <strong>{clock(total.ms)} total · {total.confirmed} {total.confirmed === 1 ? "goal" : "goals"} reached</strong>
    </div>
    <progress aria-label="Time toward next light pool" max={900000} value={total.ms % 900000}/>
    <small>{clock(900000 - Math.floor(total.ms / 1000) * 1000 % 900000)} until the next light pool</small>
    <details className="checkpoints" open={plan.length > 0 && !active}>
      <summary>{plan.length ? count + " of " + plan.length + " checkpoints · " + percent + "%" : "Create a checkpoint plan"}</summary>
      <p>Each checkpoint opens the door by the same amount. Rubric marks do not affect progress.</p>
      {plan.length > 0 && <progress aria-label="Checkpoint progress" value={count} max={plan.length}/>}
      {plan.map(item => <div key={item.id} className="checkpoint-row">
        <label><input type="checkbox" checked={item.complete} disabled={!!active}
          onChange={e => apply({type:"plan",action:{type:"check",id:item.id,complete:e.target.checked}})}/>
          {item.id===ready?.id && <strong>{results.length?"Review suggestion":"Suggested next"} · </strong>}{item.label}
          {item.detail && <small className="task-info">{item.detail.minutes} min · {["","Easy","Medium","Hard"][item.detail.difficulty]}
            {item.detail.score!==null && " · "+item.detail.score+" "+item.detail.unit}
            {" · "+item.detail.source+" at acceptance · "+item.detail.quote}
            {plan.filter(x=>!x.complete && item.detail?.after.includes(x.id)).map(x=><span key={x.id}> · After {x.label}</span>)}
          </small>}
        </label>
        {!active && <>
          {!item.complete && <button className="action" aria-label={"Focus on " + item.label}
            onClick={() => apply({type:"start",id:crypto.randomUUID(),checkpointId:item.id,goal:item.label})}>Focus</button>}
          <button className="remove" aria-label={"Remove " + item.label} onClick={() => {
            if (confirm("Remove this checkpoint from the plan? Session history will stay.")) {
              void apply({type:"plan", action:{type:"remove",id:item.id}});
            }
          }}>Remove</button>
        </>}
      </div>)}
      {percent === 100 && <p role="status">All checkpoints complete. The study is open.</p>}
      {!active && <>
        {available.length > 0 && <button className="action" onClick={() => add(available.map(c => c.label))}>Add rubric criteria</button>}
        <div className="checkpoint-row">
          <label>New checkpoint<input value={label} placeholder="Check references" onChange={e => setLabel(e.target.value)}/></label>
          <button className="action" disabled={!label.trim() || exists(label)} onClick={() => add([label])}>Add checkpoint</button>
        </div>
        {exists(label) && <small>Already in your plan.</small>}
      </>}
    </details>
    {active ? <>
      <h4>{active.goal}</h4>
      <div className="session-head">
        <strong className="focus-clock" role="timer">{clock(duration(active, now))}</strong>
        <button className="action" onClick={() => apply({type: active.since === null ? "resume" : "pause", id: active.id})}>
          {active.since === null ? "Resume timer" : "Pause timer"}
        </button>
      </div>
      <p>{desktop()?"The timer runs in the tray. Quitting or reloading pauses it.":"Pause for breaks. The timer keeps running even when you close this tab."} Notes save when you finish.</p>
      {desktop()&&active.monitored&&active.since===null&&<p>Resume the timer, then choose Connect monitor to opt back in.</p>}
      <div className="fields">
        <label>What did you work on?<textarea rows={3} value={done} onChange={e => setDone(e.target.value)}/></label>
        <label>What's left for next time? (optional)<textarea rows={3} value={next} onChange={e => setNext(e.target.value)}/></label>
      </div>
      <label><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>{active.checkpointId ? "I reached this goal and completed the checkpoint" : "I reached this goal"}</label>
      <button className="action" disabled={!done.trim()} onClick={() => apply({type:"finish", id:active.id, done, next, confirmed})}>Finish session</button>
    </> : <>
      {last && <article>
        {last.attention && <Summary data={last.attention} wall={last.finished-last.started}/>}
        <h4>Session recap · {clock(last.duration)}</h4>
        <strong>{last.confirmed ? "Reached" : "In progress"} · {last.goal}</strong>
        <p className="document">{last.done}</p>
        {reviews.filter(r=>r.session===last.id).map((r,i)=><p key={i}>Review · {r.target.label} · {r.action}</p>)}
        <a href="#practice" onClick={()=>{document.querySelector<HTMLDetailsElement>("#practice")!.open=true}}>Test my understanding</a>
        {last.next && <p className="document">Next · {last.next}</p>}
      </article>}
      {plan.length > 0 && <p>Choose Focus beside a checkpoint to work on it, or start a separate goal below.</p>}
      <div className="fields">
        <label>Focus goal<input list="criteria" placeholder="Choose a criterion or write your own goal" value={goal} onChange={e => setGoal(e.target.value)}/></label>
        <datalist id="criteria">{record.criteria.map((c,i) => <option key={i} value={c.label}/>)}</datalist>
      </div>
      <button className="action" disabled={!goal.trim()} onClick={() => apply({type:"start", id:crypto.randomUUID(), goal})}>Start focus session</button>
    </>}
    {error && <p role="alert">{error}</p>}
    {history.length > 0 && <details>
      <summary>Session history ({history.length})</summary>
      {history.slice().reverse().map(item => <article key={item.id}>
        <h4>{item.goal} · {clock(item.duration)}</h4>
        <small>{new Date(item.started).toLocaleString()} · {item.confirmed ? "Reached" : "In progress"}</small>
        {item.attention && <Summary data={item.attention} wall={item.finished-item.started}/>}
        <p className="document">{item.done}</p>
        {reviews.filter(r=>r.session===item.id).map((r,i)=><p key={i}>Review · {r.target.label} · {r.action}</p>)}
        {item.next && <p className="document">Next · {item.next}</p>}
      </article>)}
    </details>}
  </fieldset></div>;
}

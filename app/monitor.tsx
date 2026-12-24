import {useEffect,useRef,useState} from "react";
import {classify,credit,extend,keywords,labels,reminder,report,sources,type Block,type Label,type Report} from "./attention";
import {duration,type Session} from "./focus";
import {accessDoor} from "./import-store";
import type {RecordV1} from "./import-model";

const key=(id:string)=>"after-hours-focus-"+id;
export function readBlocks(id:string):Block[]{
  const rows=JSON.parse(localStorage.getItem(key(id))??"[]");
  if(!Array.isArray(rows)||!rows.every((b,i)=>Number.isSafeInteger(b.end)&&b.end>(rows[i-1]?.end??0)&&
      labels.includes(b.label)&&sources.includes(b.source)&&[0,1,2].includes(b.match)))throw Error("Invalid monitoring data");
  return rows;
}
function time(ms:number){
  return Math.floor(ms/60000)+"m "+Math.floor(ms/1000)%60+"s";
}
export function Summary({data,wall}:{data:Report;wall:number}){
  const t=data.times;
  const paused=Math.max(0,wall-Object.values(t).reduce((a,b)=>a+b,0));
  return <div className="attention-summary">
    <strong>{time(credit(data))} focused · {time(wall)} elapsed</strong>
    <p>{time(t.work)} direct work · {time(t.research)} research · {time(t.break+paused)} breaks</p>
    <p>{time(t.distraction)} likely off task · {time(t.idle)} idle · {time(t.unknown)} unclassified</p>
    <small>Longest focus stretch {time(data.longest)} · Extended distractions {data.interruptions} · Corrections {data.corrections}</small>
  </div>;
}
const offline="Monitoring off. Check the extension and Windows helper. Unobserved time is unclassified.";
export function useMonitor(record:RecordV1,now:number,pause:()=>void){
  const active=record.focus?.active;
  const session=active?.monitored?active:undefined;
  const [approved,setApproved]=useState("");
  const [excluded,setExcluded]=useState("");
  const [tools,setTools]=useState<string[]>([]);
  const [blocks,setBlocks]=useState<Block[]>([]);
  const [status,setStatus]=useState("Monitoring off");
  const [running,setRunning]=useState(false);
  const [invalid,setInvalid]=useState(false);
  const stopRef=useRef<()=>void>(()=>{});
  const pauseRef=useRef(pause);
  useEffect(()=>{pauseRef.current=pause});
  const rows=useRef<Block[]>([]);
  const prev=useRef<Block|undefined>(undefined);
  const lastReminder=useRef(-Infinity);
  function save(s:Session,next:Block[]){
    try{
      localStorage.setItem(key(s.id),JSON.stringify(next));
      rows.current=next;setBlocks(next);
      return true;
    }catch{
      stopRef.current();setStatus("Monitoring stopped. Could not save intervals in this browser.");return false;
    }
  }
  useEffect(()=>{
    if(!session)return;
    try{rows.current=readBlocks(session.id);setBlocks(rows.current)}
    catch{setInvalid(true);setStatus("Unreadable intervals. Monitoring off.")}
    const close=()=>stopRef.current();
    function sync(e:StorageEvent){
      if(e.key==="after-hours-control" && e.newValue?.startsWith(session!.id+"|")){
        close();setStatus("Session changed in another tab. Reload before reconnecting.");return;
      }
      if(e.key!==null && e.key!==key(session!.id))return;
      close();
      try{rows.current=readBlocks(session!.id);setBlocks(rows.current)}catch{setStatus(offline)}
    }
    window.addEventListener("pagehide",close);
    window.addEventListener("storage",sync);
    return ()=>{close();window.removeEventListener("pagehide",close);window.removeEventListener("storage",sync)};
  },[session?.id]);
  function correct(index:number,label:Label){
    if(!session)return;
    const current=extend(rows.current,duration(session,Date.now()));
    if(!current[index])return;
    save(session,current.map((b,i)=>i===index?{...b,label,corrected:true,learned:false}:b));
  }
  async function reconnect(s:Session){
    const latest=await accessDoor(record.doorId).catch(()=>null);
    if(latest?.id!==record.id || latest.revision!==record.revision ||
        latest.focus?.active?.id!==s.id || latest.focus.active.since===null){
      setStatus("Session changed or unavailable. Reload before reconnecting.");return;
    }
    connect(s);
  }
  function connect(s:Session){
    stopRef.current();
    try{rows.current=readBlocks(s.id);setBlocks(rows.current)}catch{setStatus("Unreadable intervals. Monitoring off.");return}
    const id=crypto.randomUUID();
    const send=(type:string,extra={})=>window.postMessage({channel:"after-hours-request",id,type,...extra},location.origin);
    let timeout:number, last=0;
    prev.current=undefined;
    function stop(){
      clearTimeout(timeout);window.removeEventListener("message",receive);
      send("stop");setRunning(false);setStatus("Monitoring off");stopRef.current=()=>{};
    }
    function watch(ms:number){
      clearTimeout(timeout);
      timeout=window.setTimeout(()=>{stop();setStatus(offline)},ms);
    }
    function receive(e:MessageEvent){
      const m=e.data;
      if(e.source!==window || e.origin!==location.origin || m?.channel!=="after-hours-response" || m.id!==id)return;
      if(m.type==="offline"){stop();setStatus(offline);return}
      if(m.type==="pair"){setStatus("Click After Hours · Focus in Chrome’s Extensions menu within 60 seconds.");watch(60000);return}
      if(m.type==="ready"){setStatus("Confirm monitoring in Windows");watch(60000);return}
      if(m.type==="pause"){stop();pauseRef.current();return}
      if(m.type==="research"){
        const i=rows.current.length-1;
        if(rows.current[i]?.label==="distraction")correctLatest(i);
        return;
      }
      if(m.type!=="sample" || !sources.includes(m.source) || ![0,1,2].includes(m.match))return;
      watch(15000);
      const elapsed=duration(s,Date.now());
      const next=tools.includes(m.source)?{...classify("study",0,""),source:m.source}:classify(m.source,m.match,s.goal+" "+record.course+" "+record.title,record.focus?.model);
      const observed=prev.current && elapsed-last<=7500 && elapsed>=last?prev.current:undefined;
      const updated=extend(rows.current,elapsed,observed);
      last=elapsed;prev.current=next;
      if(!save(s,updated))return;
      const remind=reminder(updated,lastReminder.current,s.cooldown??300000);
      if(remind)lastReminder.current=elapsed;
      send("ack",{remind,clear:next.label!=="distraction",minutes:credit(report(updated,elapsed))/60000});
      setStatus("Monitoring · "+next.label+" · "+next.source+(next.learned?" · personal estimate":next.match?" · topic overlap":""));
    }
    function correctLatest(i:number){
      const current=rows.current;
      let begin=i;
      while(begin>0 && current[begin-1].label==="distraction" && !current[begin-1].corrected)begin--;
      save(s,current.map((b,j)=>j>=begin?{...b,label:"research",corrected:true}:b));
      if(prev.current)prev.current={...prev.current,label:"research"};
    }
    setRunning(true);setStatus("Connecting to Windows…");
    stopRef.current=stop;
    window.addEventListener("message",receive);
    watch(8000);
    const detail=record.plan?.find(x=>x.id===s.checkpointId)?.detail;
    const hosts=(value:string)=>value.toLowerCase().split(/[,\s]+/).filter(x=>/^[a-z0-9.-]+$/.test(x)).slice(0,50);
    send("start",{approved:hosts(approved),excluded:hosts(excluded),terms:keywords([s.goal,record.course,record.title,detail?.quote??""].join(" "))});
  }
  function signal(id:string){
    try{localStorage.setItem("after-hours-control",id+"|"+crypto.randomUUID());localStorage.removeItem("after-hours-control")}catch{}
  }
  function finish(id:string){
    setTools([]);setApproved("");setExcluded("");
    stopRef.current();rows.current=[];setBlocks([]);lastReminder.current=-Infinity;
    try{localStorage.removeItem(key(id))}catch{setStatus("Could not remove temporary intervals.")}
  }
  const elapsed=duration(session,now);
  const data=report(blocks,elapsed);
  const live=session?credit(data):0;
  useEffect(()=>{
    window.dispatchEvent(new CustomEvent("focus-credit",{detail:{id:session?.id,live}}));
  },[session?.id,live]);
  const controls=session?<section className="attention">
    <div className="session-head"><strong role="status">{status}</strong>
      {running?<button className="action" onClick={()=>stopRef.current()}>Stop monitoring</button>:
        session.since!==null && <button className="action" onClick={()=>void reconnect(session)}>Connect monitor</button>}
    </div>
    {invalid && <button className="action" onClick={()=>{
      if(confirm("Discard unreadable monitoring intervals? The timer and notes will stay.") && save(session,[]))setInvalid(false);
    }}>Reset unreadable intervals</button>}
    <Summary data={data} wall={Math.max(0,now-session.started)}/>
    <details><summary>Review and correct time</summary>
      <p>Times exclude pauses. Mark reading, offline work or a break before finishing. Only your corrections train the assignment model.</p>
      {extend(blocks,elapsed).map((b,i)=><label className="session-head" key={i}>
        {time(blocks[i-1]?.end??0)} – {time(b.end)} · {b.source}{b.corrected?" · corrected":b.learned?" · learned":""}
        <select aria-label={"Interval "+(i+1)} value={b.label} onChange={e=>correct(i,e.target.value as Label)}>
          {labels.map(x=><option key={x}>{x}</option>)}
        </select>
      </label>)}
    </details>
  </section>:null;
  const preferences=<details>
    <summary>Session tools and website exceptions</summary>
    <p>Use exact hostnames separated by commas. Preferences reset on reload or finish. Excluded sites skip title matching.</p>
    <label>Research sites<input value={approved} placeholder="docs.python.org" onChange={e=>setApproved(e.target.value)}/></label>
    <label>Exclude sites<input value={excluded} placeholder="example.org" onChange={e=>setExcluded(e.target.value)}/></label>
    {["editor","office"].map(tool=><label key={tool}><input type="checkbox" checked={tools.includes(tool)}
      onChange={e=>setTools(e.target.checked?[...tools,tool]:tools.filter(t=>t!==tool))}/>Count {tool} apps as work</label>)}
  </details>;
  return {signal,preferences,controls,connect,live,finish,stop:()=>stopRef.current()};
}

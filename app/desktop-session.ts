import type {RecordV1} from "./import-model";
import {transition,type Session} from "./focus.ts";

const marker="after-hours.desktop-clock";

type DesktopWindow = Window & {chrome?:{webview?:EventTarget & {postMessage:(value:unknown)=>void}}};
export function desktop(){
  if(typeof window!=="undefined" && location.origin==="https://after-hours.test")
    return (window as DesktopWindow).chrome?.webview;
}

// The timestamp is only a recovery hint, scoped to one uninterrupted stretch.
// It is not a new history entry and is never included in a portable backup.
export function rememberClock(session:Session|undefined){
  if(!desktop() || !session || session.since===null)return;
  const {id,since}=session;
  function save(){
    try{
      localStorage.setItem(marker,JSON.stringify({id,since,time:Date.now()}));
    }catch{ /* The committed focus record and any monitored blocks remain authoritative. */ }
  }
  save();
  const timer=window.setInterval(save,15000);
  window.addEventListener("after-hours-exit",save);
  window.addEventListener("pagehide",save);
  return ()=>{
    window.clearInterval(timer);
    window.removeEventListener("after-hours-exit",save);
    window.removeEventListener("pagehide",save);
  };
}

export function pauseInterrupted(record:RecordV1,raw:string|null,observed:number,now:number){
  const session=record.focus?.active;
  if(!session || session.since===null)return record;
  let time=session.since;
  try{
    const stamp=JSON.parse(raw??"null");
    if(stamp?.id===session.id && stamp.since===session.since && Number.isSafeInteger(stamp.time))
      time=Math.max(time,Math.min(now,stamp.time));
  }catch{ /* Ignore damaged or stale timestamps. */ }
  time=Math.max(time,session.since+Math.max(0,observed-session.banked));
  return transition(record,{type:"pause",id:session.id},time);
}

export function savedClock(){
  try{return localStorage.getItem(marker)}catch{return null}
}

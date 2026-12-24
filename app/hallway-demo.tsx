"use client";

import { useEffect, useState } from "react";
import { progress } from "./checkpoints";
import { totals } from "./focus";
import { AssignmentPanel } from "./assignment-panel";
import {profile} from "./learning";
import { accessDoor, learning } from "./import-store";
import type { RecordV1 } from "./import-model";
import {desktop,pauseInterrupted,rememberClock,savedClock} from "./desktop-session";
import {readBlocks} from "./monitor";
import { OllamaPanel } from "./ollama-panel";
import { BackupPanel } from "./backup-panel";
import { PixelScene } from "./pixel-scene";
import { assignment, previewDoor } from "./demo-content";
import { blockMs, dispatch, elapsed, litPools, loadRun, storageKey, type Action, type Run } from "./demo-state";

export default function HallwayDemo() {
  const [personal, setPersonal] = useState<RecordV1 | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  function restoreAssignment() {
    setLoading(true);
    setFailed(false);
    accessDoor(previewDoor.id).then(async record=>{
      const active=record?.focus?.active;
      if(record && active && active.since!==null && desktop()){
        let observed=0;
        if(active.monitored){
          // A damaged interval log must not lock the user out of the assignment.
          // The monitor panel keeps the log and offers its existing reset control.
          try{observed=readBlocks(active.id).at(-1)?.end??0}catch{}
        }
        const paused=pauseInterrupted(record,savedClock(),observed,Date.now());
        await accessDoor(previewDoor.id,paused);
        setPersonal(paused);
      }else setPersonal(record);
    }).catch(() => setFailed(true)).finally(() => setLoading(false));
  }
  useEffect(restoreAssignment, []);
  useEffect(()=>rememberClock(personal?.focus?.active),[personal?.focus?.active]);
  useEffect(()=>{desktop()?.postMessage({channel:"after-hours-ready"})},[]);
  const [run, setRun] = useState<Run | null>(null);
  const [ready, setReady] = useState(false);
  const [door, setDoor] = useState<"assignment" | "preview" | null>(null);
  const [error, setError] = useState("");
  const [dates,setDates]=useState<number[]>([]);
  useEffect(()=>{
    if(!personal)return;
    let live=true;
    const refresh=()=>learning(personal).then(data=>{if(live)setDates(profile(data.attempts).map(x=>x.due))}).catch(()=>{if(live)setDates([])});
    refresh();
    window.addEventListener("learning-change",refresh);
    return ()=>{live=false;window.removeEventListener("learning-change",refresh)};
  },[personal]);
  const [now, setNow] = useState(0);

  useEffect(() => {
    function restore() {
      try {
        setRun(loadRun(localStorage));
        setError("");
        setReady(true);
      } catch {
        setReady(false);
        setError("Saved progress could not be opened. You can start a fresh demo.");
      }
    }
    function sync(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) restore();
    }
    restore();
    // Timers use persisted timestamps. A hidden hallway needs no display ticks.
    let timer: number | undefined;
    function visibility() {
      window.clearInterval(timer);
      document.documentElement.classList.toggle("hallway-hidden", document.hidden);
      setNow(Date.now());
      if (!document.hidden) timer = window.setInterval(() => setNow(Date.now()), 1000);
    }
    visibility();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("storage", sync);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
      document.documentElement.classList.remove("hallway-hidden");
      window.removeEventListener("storage", sync);
    };
  }, []);

  function apply(action: Action) {
    try {
      setRun(dispatch(localStorage, action));
      setError("");
    } catch {
      setError("Progress could not be saved. Try the action again.");
    }
  }

  const [credit,setCredit]=useState({id:"",live:0});
  useEffect(()=>{
    const receive=(event:Event)=>setCredit((event as CustomEvent).detail);
    window.addEventListener("focus-credit",receive);
    return ()=>window.removeEventListener("focus-credit",receive);
  },[]);
  const personalStats = totals(personal?.focus, now,credit.id===personal?.focus?.active?.id?credit.live:0);
  const planned = Boolean(personal?.plan?.length);
  const { fraction, percent } = progress(personal?.plan);
  const openness = planned ? fraction : personalStats.confirmed ? 0.61 : 0;
  const viewingPersonal = door === "preview" && !!personal;
  const pools = viewingPersonal ? personalStats.pools : litPools(run);
  const seconds = run ? Math.floor(elapsed(run, now) / 1000) : 0;
  const timer = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");

  return (
    <main>
      <header className="masthead">
        <h1>After Hours</h1>
        <p className="pool-count" aria-live="polite"><span className={pools ? "spark lit" : "spark"} />{viewingPersonal ? pools + (pools === 1 ? " light pool lit" : " light pools lit") : pools + " of 1 light pools lit"}</p>
      </header>
      <section className="corridor" aria-label="Library hallway">
        <div className="window" aria-hidden="true"><PixelScene scene="hills" /></div>
        <div className="lantern" aria-hidden="true" />
        <div className={litPools(run) ? "floor-pool lit" : "floor-pool"} aria-hidden="true" />
        <div className={"floor-pool personal-pool" + (personalStats.pools ? " lit" : "")} aria-hidden="true" />
        <div className="doors">
          <button className={"door playable" + (run?.confirmed ? " widened" : "")} aria-pressed={door !== "preview" && (door === "assignment" || Boolean(run))} disabled={!ready} onClick={() => setDoor("assignment")}>
            <span className={"study-art" + (run?.stage === "ending" ? " fully-open" : "")} aria-hidden="true"><PixelScene scene="study" /></span><span>COMP3411</span><strong>A* Search</strong><small>{run?.stage === "ending" ? "Complete" : run ? "Resume" : "Enter"}</small>
          </button>
          <button className={"door preview" + (personal ? " playable" : "") + (openness ? " widened" : "")} aria-pressed={door === "preview"} onClick={() => setDoor("preview")}>
            {personal && <span className="study-art" style={{clipPath: "inset(0 0 0 " + 100 * (1 - openness) + "%)"}} aria-hidden="true"><PixelScene scene="study" /></span>}
            <span>{personal ? personal.course || "Personal" : "Future assignment"}</span>
            <strong>{personal?.title ?? previewDoor.title}</strong><small>{planned && percent + "% · "}{personal?.focus?.active ? personal.focus.active.since === null ? "Paused" : "In focus" : personal ? "Open" : "Preview"}{personal&&dates.some(d=>d<=now)&&" · Revision due"}</small>
          </button>
        </div>
      </section>
      {error && <p className="error" role="alert">{error}</p>}
      {!ready && error && <button className="action" onClick={() => {
        try {
          localStorage.removeItem(storageKey);
          setRun(null);
          setDoor(null);
          setReady(true);
          setError("");
        } catch {
          setError("Browser storage is unavailable. Allow site storage and try again.");
        }
      }}>Discard unreadable save and start fresh</button>}
      {!ready && !error && <p role="status">Opening the library…</p>}
      <div hidden={door !== "preview"}>
        {loading ? <p>Loading assignment…</p> : failed ?
          <p role="alert">Could not open your assignment. <button className="action" onClick={restoreAssignment}>Retry</button></p> :
          <AssignmentPanel now={now} saved={personal} onSave={setPersonal}/>}
      </div>
      {ready && door !== "preview" && (door === "assignment" || run) && (
        <section className="paper" aria-live="polite">
          {!run && <>
            <h2>{assignment.title}</h2><p>{assignment.brief}</p>
            <button className="action" onClick={() => apply({ type: "start", id: crypto.randomUUID(), now: Date.now() })}>Start session</button>
          </>}
          {run?.stage === "session" && <>
            <div className="session-head"><h2>{assignment.title}</h2><span aria-label="Focus time">{timer} / {blockMs / 60_000}:00</span></div>
            <p>{assignment.brief}</p>
            <ul className="edges">{assignment.edges.map(edge => <li key={edge}>{edge}</li>)}</ul>
            {run.preparedAt === null
              ? <button className="action" onClick={() => apply({ type: "prepare", id: run.id, now: Date.now() })}>Use prepared work</button>
              : <>
                <h3>Prepared trace</h3><p>{run.draft}</p>
                <h3>Prepared feedback</h3><p>{assignment.review}</p>
                {run.confirmed
                  ? <><p>Checkpoint confirmed. The study door has widened.</p><button className="action" onClick={() => apply({ type: "finish", id: run.id, now: Date.now() })}>Finish session</button></>
                  : <button className="action" onClick={() => apply({ type: "confirm" })}>Confirm checkpoint</button>}
              </>}
          </>}
          {run?.stage === "recap" && <>
            <h2>Session recap</h2><p>{assignment.recap}</p>
            <p>One simulated 15-minute block completed. One light pool lit.</p>
            <p>Next, answer three questions to revisit the trace and unlock the study.</p>
            <button className="action" onClick={() => apply({ type: "quiz" })}>Take quiz</button>
          </>}
          {run?.stage === "quiz" && <>
            <h2>Check your understanding</h2>
            {assignment.questions.map((question, index) => (
              <fieldset key={question.prompt}>
                <legend>{question.prompt}</legend>
                {question.choices.map((choice, choiceIndex) => (
                  <label key={choice}><input type="radio" name={"question-" + index} checked={run.answers[index] === choiceIndex} onChange={() => apply({ type: "answer", question: index, choice: choiceIndex })} />{choice}</label>
                ))}
              </fieldset>
            ))}
            <button className="action" disabled={run.answers.includes(null)} onClick={() => apply({ type: "submit" })}>Submit quiz</button>
          </>}
          {run?.stage === "results" && <>
            <h2>Quiz feedback</h2>
            <p>{assignment.questions.filter((question, index) => question.correct === run.answers[index]).length} of {assignment.questions.length} correct</p>
            <ol>{assignment.questions.map(question => <li key={question.prompt}>{question.explanation}</li>)}</ol>
            <button className="action" onClick={() => apply({ type: "ending" })}>Continue to ending</button>
          </>}
          {run?.stage === "ending" && <div className="ending">
            <div className="key" aria-hidden="true" />
            <h2>The study is yours</h2><p>You earned the key. The A* assignment is complete.</p>
          </div>}
        </section>
      )}
      <OllamaPanel />
      <BackupPanel />
    </main>
  );
}

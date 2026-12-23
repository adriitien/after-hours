import { TutorPanel } from "./tutor-panel";
import { ReviewPanel } from "./review-panel";
import { PlanReview } from "./plan-review";
import { useEffect, useRef, useState } from "react";
import { FocusPanel } from "./focus-panel";
import { previewDoor } from "./demo-content";
import { editSection, emptyDraft, issues, prepare, totalWarning, type Draft, type Part, type RecordV1 } from "./import-model";
import { accessDoor } from "./import-store";
import { readPdf, type Source } from "./pdf-reader";

function PageView({ source, number }: { source: Source; number: number }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = host.current!;
    const canvas = document.createElement("canvas");
    node.replaceChildren(canvas);
    let cancelled = false;
    source.page(number).then(page => {
      if (cancelled) return;
      const base = page.getViewport({scale: 1});
      const viewport = page.getViewport({scale: Math.min(1200 / base.width, 2000 / base.height)});
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      return page.render({canvas, viewport}).promise;
    }).catch(() => { if (!cancelled) node.textContent = "Page preview unavailable."; });
    return () => { cancelled = true; };
  }, [source, number]);
  return <div ref={host} />;
}

function provenance(s: Draft[Part]) {
  return s.filename ? s.filename + " · Pages " + s.pages.join(", ") : "Manual entry";
}

export function AssignmentPanel({ saved, onSave, now }: { now: number;
  saved: RecordV1 | null; onSave: (record: RecordV1) => void;
}) {
  const [library,setLibrary]=useState<{id:string;works:import("./reviewer").Work[]}>();
  const [reviews,setReviews]=useState<import("./reviewer").Result[]>([]);
  const [results,setResults]=useState<import("./reviewer").Result[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sources = useRef<Partial<Record<Part, Source>>>({});
  const [page, setPage] = useState({brief: 1, rubric: 1});
  function clear() {
    new Set(Object.values(sources.current)).forEach(s => s?.close());
    sources.current = {};
  }
  useEffect(() => clear, []);
  function finish() {
    clear();
    setError("");
    setDraft(null);
  }
  if (!draft) return <section className="paper importer">
    <h2>{saved?.title ?? previewDoor.title}</h2>
    {saved ? <>
      <p>{saved.course} {saved.due && " · Due " + saved.due.replace("T", " ")}</p>
      {!saved.focus?.active && <PlanReview key={saved.id+saved.revision} record={saved} onSave={onSave} busy={busy} setBusy={setBusy}/>}
      <ReviewPanel key={"review"+saved.id} record={saved} busy={busy} setBusy={setBusy} onResults={setResults} onHistory={setReviews} onLibrary={setLibrary}/>
      <FocusPanel reviews={reviews} results={results} key={saved.id} record={saved} now={now} onSave={onSave} busy={busy} setBusy={setBusy}/>
      <TutorPanel works={library?.id===saved.id?library.works:[]} record={saved} key={"tutor"+saved.id} now={now} busy={busy} setBusy={setBusy}/>
      {(["brief","rubric"] as const).map(part => <div key={part}>
        <h3>{part === "brief" ? "Assignment brief" : "Marking rubric"}</h3>
        <small>{provenance(saved[part])}</small>
        <p className="document">{saved[part].text}</p>
      </div>)}
      {saved.criteria.map((c,i) => <p key={i}>{c.label} {c.score && c.score + saved.unit} {c.page && " · p. " + c.page}</p>)}
      <p>{totalWarning(saved)}</p>
      <button disabled={busy || !!saved.focus?.active} className="action" onClick={() => {setReplace(false); setDraft(saved);}}>Edit assignment</button>
    </> : <p>This room is available for your assignment. A* Search is across the hall.</p>}
    <button disabled={busy || !!saved?.focus?.active} className="action" onClick={() => {setReplace(!!saved); setDraft(emptyDraft());}}>
      {saved ? "Replace assignment" : "Import assignment"}
    </button>
  </section>;

  const d = draft;
  function attach(part: Part, source: Source) {
    const old = sources.current[part];
    sources.current[part] = source;
    if (old && !Object.values(sources.current).includes(old)) old.close();
    setPage({...page, [part]: 1});
    select(part, source, source.pages.map((_,i) => i+1));
  }
  function select(part: Part, source: Source, pages: number[]) {
    setDraft(editSection(d, part, { filename: source.filename, pages,
      text: pages.map(n => source.pages[n-1]).join("\n\n") }));
  }
  async function load(part: Part, file: File) {
    setBusy(true);
    setError("");
    try { attach(part, await readPdf(file)); }
    catch { setError("Could not read the " + part + " PDF. Try an unlocked copy or paste text."); }
    finally { setBusy(false); }
  }
  function scoring(change: Partial<Draft>) {
    setDraft({...editSection(d, "rubric", {}), ...change});
  }
  async function save() {
    if (busy || issues(d).length) return;
    if (replace && !confirm("Replace this assignment and delete its saved text, work revisions, reviews, practice cards and focus history? Concept names and recall statistics stay.")) return;
    setBusy(true);
    try {
      const record = prepare(d, previewDoor.id, saved, replace);
      await accessDoor(previewDoor.id, record);
      onSave(record);
      finish();
    } catch { setError("Save failed. Check browser storage or changes in another tab. Your edits are still here."); }
    finally { setBusy(false); }
  }

  return <section className="paper importer">
    <h2>{d.title.trim() || "Import assignment"}</h2>
    <p>Saved only in this browser. Clearing site data removes assignments. Refreshing discards unsaved edits. Original PDFs are kept only during review.</p>
    <fieldset disabled={busy}>
      <div className="fields">
        <label>Assignment title<input value={d.title} onChange={e => setDraft({...d,title:e.target.value})}/></label>
        <label>Course<input value={d.course} onChange={e => setDraft({...d,course:e.target.value})}/></label>
        <label>Due (local time)<input type="datetime-local" value={d.due} onChange={e => setDraft({...d,due:e.target.value})}/></label>
      </div>
      {(["brief","rubric"] as const).map(part => {
        const source = sources.current[part];
        const section = d[part];
        const name = part === "brief" ? "Assignment brief" : "Marking rubric";
        return <div key={part}>
          <h3>{name}</h3>
          <label>{name} PDF<input type="file" accept="application/pdf,.pdf" onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void load(part,file);
          }}/></label>
          {part === "rubric" && sources.current.brief && <button className="action" onClick={() => attach(part,sources.current.brief!)}>Rubric included in brief</button>}
          <p>{provenance(section)}</p>
          {source && <>
            <small>Changing pages or loading another PDF replaces edited text. Check table columns against the original.</small>
            <div className="pages">{source.pages.map((text,i) => <label key={i}>
              <input type="checkbox" checked={section.pages.includes(i+1)} onChange={e => select(part,source,
                e.target.checked ? [...section.pages,i+1].sort((a,b)=>a-b) : section.pages.filter(n=>n!==i+1))}/>
              {i+1}{!text && " (no text, paste manually)"}
            </label>)}</div>
          </>}
          <div className="fields">
            {source && <div>
              <label>Preview page<select value={page[part]} onChange={e => setPage({...page,[part]:+e.target.value})}>
                {source.pages.map((_,i) => <option key={i}>{i+1}</option>)}
              </select></label>
              <PageView source={source} number={page[part]}/>
            </div>}
            <label>{name} text<textarea rows={source ? 22 : 7} placeholder="Paste or correct text here" value={section.text}
              onChange={e => setDraft(editSection(d,part,{text:e.target.value}))}/></label>
          </div>
          {part === "rubric" && <>
            <div className="fields">
              <label>Scoring<select value={d.unit} onChange={e => scoring({unit:e.target.value as Draft["unit"]})}>
                <option>marks</option><option>%</option>
              </select></label>
              {d.unit === "marks" && <label>Total marks (optional)<input type="number" value={d.total} onChange={e => scoring({total:e.target.value})}/></label>}
            </div>
            {d.criteria.map((c,i) => <div className="fields" key={i}>
              {(["label","score","page"] as const).map(k => <label key={k}>
                {{label:"Criterion",score:d.unit,page:"Source page"}[k]}
                <input type={k==="label"?"text":"number"} value={c[k]} onChange={e => scoring({
                  criteria:d.criteria.map((row,j)=>j===i?{...row,[k]:e.target.value}:row)})}/>
              </label>)}
              <button className="action" onClick={() => scoring({criteria:d.criteria.filter((_,j)=>i!==j)})}>Remove</button>
            </div>)}
            <button className="action" onClick={() => scoring({criteria:[...d.criteria,{label:"",score:"",page:""}]})}>Add criterion</button>
            <p role="status">{totalWarning(d)}</p>
          </>}
          <label><input type="checkbox" disabled={!section.text.trim()} checked={section.reviewed}
            onChange={e => setDraft({...d,[part]:{...section,reviewed:e.target.checked}})}/>
            {part==="brief"?"I checked the deliverables and submission rules":"I checked the rubric, grade bands and scores"}
          </label>
        </div>;
      })}
      <p>Door label · {d.title.trim() || "Untitled"}</p>
      <p>{issues(d).join(" ")}</p>
      <button className="action" disabled={!!issues(d).length} onClick={save}>Save to door</button>
      <button className="action" onClick={finish}>Cancel</button>
    </fieldset>
    {busy && <p role="status">Processing…</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

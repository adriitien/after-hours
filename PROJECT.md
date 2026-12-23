# 2026–2027 Summer · Foundation and hallway demo

## Scope

The project plan puts the public assignment-focus demo first and the private Windows prototype second. The planned web stack is TypeScript, React, Next.js and CSS. Keep SQLite and hosted AI for later work. Preserve the wider design of 15-minute light pools, a door that widens when checkpoints are confirmed and a key at the ending. Document import, computer vision, live review, adaptive tutoring, planning and Windows distraction reminders are later milestones.

This milestone opens in a hallway with exactly two doors. One opens a complete example assignment. The other shows that it is unavailable in this demo. A first-time visitor can start a focus session, work through a prepared example, finish the session, see one lit pool and read the recap, answer a short quiz and reach the ending.

## Build order

1. Inspect the target repo and use its existing tooling, layout and conventions. If it is empty, scaffold Next.js with TypeScript, React and CSS. Keep domain transitions, browser storage, fixture content and UI in separate modules.
2. Seed two stable door IDs and one assignment fixture. Proposed assignment is a short COMP3411 A* exercise. Include a brief, checkpoint, sample draft, prepared review feedback, recap template, quiz with correct answers and explanations, and ending copy. Use versioned fixture IDs so saved quiz progress can be restored against the same questions.
3. Build the hallway and assignment workspace with keyboard-accessible doors. The playable door opens or resumes the run. The preview door explains its status without changing progress. Derive lighting and door width from saved progress.
4. Wire session start and finish. Use a demo action such as **Use prepared work** to load the sample draft and simulate one 15-minute focus block, so the full path can be played immediately. Show the checkpoint and let the visitor confirm it. **Finish session** records the work and opens the recap with one pool lit. The recap shows what was done, what remains and the next action.
5. Let the visitor answer and submit the quiz. Score against the fixture, show explanations and offer **Continue to ending** after submission, including for incorrect answers. Show the key and completed assignment state at the ending. Use the same fixture-backed response interface for prepared review, recap and quiz feedback throughout the demo.
6. Run the checks below through the normal UI and add a focused regression test for completion retries. Record actual results and the run command here once built.

## State and completion contract

Proposed demo storage is one versioned browser-local snapshot per origin. Persist door and assignment IDs, session ID and timestamps, draft/checkpoint data, completion record, quiz choices and submission, and current stage. Hydrate before rendering a playable state. Restore the active, recap, quiz or ending stage from that snapshot. Derive elapsed time from timestamps and use an explicit finish action to record completion. Persist each transition before navigating or showing success. If a write fails, keep the current screen available for retry and show a save error.

Give each started session a stable ID. On finish, read the saved state and add a completion keyed by session ID only if that ID has no completion. Save the completion, checkpoint outcome and recap inputs together. Derive lit pools from the unique completion records, with one pool for the one prepared block. A repeated finish returns the original completion and preserves any later quiz or ending progress. Disable repeat clicks while processing as UI feedback. The completion rule also applies when the action itself is replayed.

## Acceptance checks

| Check | Steps | Expected result |
| --- | --- | --- |
| Full path | Start fresh, choose the playable door, use prepared work, confirm the checkpoint, finish, take the quiz and continue. | Exactly two doors, one playable assignment, one lit pool, a recap, quiz feedback and the ending. The path runs without credentials or model calls. |
| Refresh mid-session | Start, load prepared work and refresh before finishing. | Same session ID, draft, checkpoint state and timer basis. Zero lit pools until finish. |
| Refresh after finish | Finish, refresh on recap, answer part of the quiz and refresh again. Complete the quiz and refresh at the ending. | One pool throughout. The same recap, quiz selections and ending restore at the corresponding stages. |
| Duplicate finish | Invoke the completion action twice with the same session ID, including a replay after reload. Compare state after both calls. | One completion, one lit pool and the original recap. Replaying after reaching the ending preserves the ending. |
| Preview door | Open the second door from a fresh run. | Preview status is clear and creates no session or pool. |

## Handoff status

The shared repository is [adriitien/after-hours](https://github.com/adriitien/after-hours). This implementation uses the planned Next.js and TypeScript stack, browser-local saves and a fixture-backed COMP3411 A* exercise. The rainlit hallway, widening door, pool and key use CSS. The preview door creates no session and the quiz can lead to the ending with an incorrect answer.

Run with Node.js 24 using `npm install` then `npm run dev`. To check the production bundle use `npm run build`. The state and storage regression suite runs with `npm test`.

## Verification on 23 December 2026

The local main branch and its origin/main tracking reference pointed to commit 7f86a1b. All three storage regression tests passed. After installing dependencies, the Next.js 16.5.3 production build passed compilation, TypeScript checks and static page generation.

A headless Chrome playthrough against the production server verified that the preview door created no session, refreshing restored the prepared session and widened door, and two immediate Finish clicks produced a recap with exactly one lit pool. The recap survived reload. A partially answered quiz retained its selection after reload. The ending restored with the fully open study and one pool. After injecting invalid JSON, the recovery button cleared the demo save and a fresh session started successfully.

## Hallway artwork and save recovery

The window shows original pixel hills, pines and a distant lit cottage with animated rain. The lantern flickers. Confirming the saved checkpoint opens a wider view into the amber study. The ending reveals the full study through the door. The floor pool still follows session completion. Reduced-motion mode keeps the weather and lighting still. An unreadable save offers an explicit fresh start scoped to this demo.

## Assignment document import — proposed next milestone

The hallway demo is complete. This section describes planned work. Keep the A* door playable throughout. Use the existing second door (`logic-study`) for one personal assignment. Keep its preview when empty and offer **Import assignment** inside that panel.

### Import and review

1. Choose a brief and a separate rubric, or select **Rubric included in brief**. Start with text-based PDFs and a paste option for each section. Extract pages in the browser with PDF.js. Keep files in memory and make no external uploads or model calls.
2. Show the source page beside editable text. Let the user select pages for the brief and rubric, including overlapping ranges. Flag empty pages and warn that tables may lose column order. Allow manual correction or pasted text for scans, locked files or extraction failures. Keep the other document intact on retry.
3. Enter a title, optionally record the course and due date, and check the brief for deliverables and submission rules. Preserve the full rubric text including grade bands. Let the user mark criteria and enter marks or percentages manually with source page references. Warn about inconsistent totals when a total is known. Never infer missing marks.
4. Require a title, non-empty brief and rubric and separate review confirmations. Editing a section clears its confirmation. Preview the door label and choose **Save to door**. Cancel discards the in-memory draft. Explain that refreshing before saving loses edits.
5. Reopen the door to read the reviewed brief and rubric or edit a copy. Require explicit confirmation before replacing a saved assignment. Import alone creates no session, checkpoint, light pool or door movement. Personal focus sessions, AI feedback, OCR and DOCX support are later work.

### Implementation order and checks

- Define a reviewed assignment with a stable assignment ID, door ID, metadata, reviewed sections, filenames and page references, criteria and revision. Keep the draft separate. Test validation and review resets with pasted text first.
- Add a browser-only PDF reader returning page-numbered text and warnings. Test separate PDFs, a combined PDF, a split rubric table and a scanned page.
- Build the review panel and persist the reviewed record and door binding together in one versioned IndexedDB transaction. Store no original files. Explain that saves stay in this browser profile and can be lost if site data is cleared. On failure keep edits available for retry and the prior record intact.
- In `app/hallway-demo.tsx`, load the binding independently of the demo run. Prefer explicit door selection over automatic A* resume. Keep imported data independent of demo localStorage recovery. Show a retry option on read errors.
- Verify cancel, failed save, double save, edit, replacement and reload. Check the second door restores the reviewed text while an existing A* run retains its stage and pool count. Run the original demo checks, `npm test` and `npm run build`.

## Assignment import implementation — 23 December 2026

The second door now accepts separate or combined PDFs and pasted text. Select pages, compare a page preview with editable text, confirm each section and save to IndexedDB. Switching doors keeps the draft mounted. Reloading discards unsaved changes. Saved assignments retain text and source references only. Reattach PDFs to view original pages during a later edit. Criterion entry is manual and optional. The second door is for reading and editing, with personal sessions still pending.

The npm registry was unreachable. The local browser distribution of pdfjs-dist 5.6.205 is included under public/pdfjs with its Apache licence. Update the main module and worker together. No external PDF service is used.

All six tests and the production build passed. Chrome timed out reaching the loopback server, so the browser check used Playwright routing to serve the production HTML and assets from disk. A generated two-page PDF yielded separate brief and rubric text after page selection. Verified save, separate rubric upload during editing, cancel and reload with the A* session preserved. Live server delivery, scanned documents, complex tables and storage failures still need browser verification.

## Personal focus sessions — 23 December 2026

The second door now supports manual focus sessions. Choose a rubric criterion or type a goal. The clock runs across tab changes, reloads and browser closure until paused or finished. It measures elapsed time and does not detect distractions. Pause before leaving. Session transitions and completed recaps share the assignment's IndexedDB record and revision. Unsaved progress notes and the goal confirmation are held in memory until Finish session.

Every cumulative 15 minutes adds a pool to the personal count, including time carried from short sessions. The personal floor glow appears at the first pool. Confirming a goal on finish widens the door once. There is no inferred completion percentage. Each recap records the user's progress and optional next step, which prefills the next goal. History survives assignment edits. Replacing the assignment clears its history after confirmation. Finish the current session before editing or replacing the assignment. The A* demo remains independent.

Eight automated tests passed. A Chrome check using routed production assets and a simulated clock verified PDF import, starting a session, one pool after 15 minutes, pause across reload, resume, goal confirmation, recap persistence, the next goal and returning to an existing A* session. No live AI, automatic app monitoring or personal quiz is included.

## Personal checkpoint plans — 23 December 2026

Open Create a checkpoint plan in the saved assignment panel. Add a copy of the entered rubric criteria or create individual tasks. Duplicate labels are skipped. Later rubric edits do not overwrite the plan. Each checkpoint has equal weight. The door reveals the study in proportion to completed checkpoints, independent of marks and time. Without a plan, the earlier confirmed-goal behaviour remains.

Use Focus beside an unfinished checkpoint to link it to a session. Confirming that goal at finish saves the recap and completes the checkpoint together. Separate goals do not change the plan. Outside sessions, checking, reopening or removing items updates progress without creating time or history. Replacing an assignment clears its plan. Reaching 100% reveals the full study and leaves the plan editable.

The production build and all ten automated tests passed. Chrome with routed production assets verified adding a criterion and custom task, linked completion, 50% after reload, 100% on manual completion and returning to 50% after reopening a task.

## Assignment analysis and planning - first implementation, 23 December 2026

Open **Analyse assignment & plan checkpoints** on the saved personal door outside a session. Choose rules or local AI explicitly. Drafts live in memory. Changing the saved revision, editing the assignment or refreshing discards the draft. Acceptance appends unfinished checkpoints in recommended order in one revision-checked IndexedDB write. Existing IDs, history and equal-weight progress rules remain intact. More checkpoints can reduce the displayed percentage. Dependencies guide recommendations and allow manual overrides. Quotes refer to the text at acceptance.

- Rules split sentences and lines, classify candidates by patterns and propose rough durations and dependencies. Review the first 40 candidates at most. Tables, wrapped lines, grade bands and duplicate content require manual review.
- Local AI targets a locally installed Ollama qwen3.5:4b-q4_K_M via browser requests to 127.0.0.1:11434. Run the app on localhost and use a local model. No hosted fallback or automatic downloads. Only reviewed text and criteria are sent. Model availability, browser permissions and memory may limit this path. Reject inputs above 5500 JSON bytes and limit output to 24 tasks. Long-document processing remains open.
- Validate model structure, source substrings after whitespace normalisation, unique labels, numeric ranges and acyclic dependencies. Quote matching cannot establish correct interpretation or coverage. Scores are tentative single explicit mark or percent matches in criterion quotes. Check for repeated marks. Estimates are editable heuristics or model suggestions. No learned personal estimates or embeddings yet.
- Width-eight beam search explores prerequisite-compatible sequences using weighted completion time and a late penalty. Difficulty and marks raise priority. The due date assumes continuous work starting now. The saved order is static. Suggested next skips completed tasks and outstanding prerequisites.

Verification: npm test passed 15/15 and npm run build passed after moving the old generated .next cache aside. Headless Chrome using routed production assets and a simulated unavailable model verified paste import, fallback, editing, acceptance, linked session completion and 1/3 progress after reload. Model protocol tests used mocked responses. No live Ollama service was available. Before closing this milestone, verify live inference against representative assignments, evaluate omissions and incorrect links, and address long documents.

### Qwen3.5 local integration - 23 December 2026

Confirmed the local qwen3.5:4b-q4_K_M manifest and six layer sizes. The planner requests structured output with thinking off and releases the model after inference to reduce idle memory use. The 8192-token context remains unbenchmarked. All 15 automated tests passed. Run node tests/live-ollama.mjs from the project directory with Ollama open for a synthetic A* assignment check. It checks structure, quote matching, prerequisites and five expected evidence fragments. Workspace requests to the desktop server and a temporary loopback instance timed out before inference. The temporary instance was stopped. Less than 1 GiB of system memory was available during testing. Live quality and speed remain unverified.

### First live sample - 23 December 2026

The user ran Qwen3.5 locally in 100.589 seconds. All five evidence fragments appeared, but both graded qualities were classified as constraints. Updated the prompt and added a conservative correction for matched rubric quotes ending in explicit marks. The live check now verifies both weights and the word limit, prints scores and announces the wait. All 16 automated tests and typecheck passed. The corrected path has been tested with the observed quotes, pending a fresh live run. Long assignments and performance remain open.

### Long documents and rubric tables - 23 December 2026

The 5500-byte limit now applies per request. Larger inputs split into sequential sections, preserving reviewed text and preferring sentence or line boundaries. Optional manual hints accompany the final section only when space permits. Each section has a six-minute timeout and at most 24 AI tasks. Show section progress and allow cancellation. Keep the model warm between sections for up to two minutes and request unloading after the last. Use 4096 context for small requests, 8192 otherwise. Merge exact repeated evidence and labels, remap dependencies and ask for cross-section review. Late failure currently requires a retry. Long jobs may take many minutes. New latency is unmeasured.

For simple labelled marks tables, propose trailing numeric scores only if they sum to the explicit table total and agree with any reviewed total. These are draft suggestions. Rules prioritise weighted criteria and submission obligations across the document before the 40-item cut. Beam search uses bit sets and the editor only renders prerequisites for the expanded row.

17 tests passed including mocked multi-section requests, Unicode boundaries, cancellation and rubric totals. Production build passed. Tested the local 14-page COMP3411 assignment using pypdf text and page 11 for the rubric, without adding the document to Git. Ten model payloads prepared, no live model run on this file. Rules surfaced the oral discussion, ZIP and notebook. Headless Chrome with routed production assets confirmed seven weights (2, 2, 2, 2, 6, 6, 5), 39 prerequisite choices and a saved 0/40 plan after reload. This verifies integration, not the quality of every proposed task. Still need live timing, classification and cross-section dependency evaluation.

### Second live sample and coverage recovery - 23 December 2026

The second local request finished in about one minute. Its two rows mentioned A* and PDF only in labels and omitted report clarity. The evidence test correctly failed. Added a deterministic pass for short explicit instructions and marked rubric lines, independent of the model prompt. It separates merged work and checks when a label contains the action, and expands unique partial rubric quotes. Rule contributions and split labels are visible during review. The CLI reports combined coverage. This is heuristic and may miss paraphrases or add overlapping work.

Replaying the two observed rows recovered five source items including both scores and an unweighted word limit. All 19 tests and production build passed after moving aside the stale Next cache. A fresh live run of the revised planner remains pending.

### Third live sample - 23 December 2026

The user reported 87.153 seconds, five supported quotes, both scores and zero rule additions. The earlier test missed an incorrect constraint label on the A* implementation. The planner now reclassifies exact positive instructions with no recognised restriction language and marks the correction for review. The sample check requires one correctly typed and weighted row per expected item, including the PDF deliverable. A replay with the observed labels and quotes passed, as did all 20 automated tests and TypeScript. No new live model inference was performed. Real multi-section AI quality is still unverified.

### Full COMP3411 benchmark - 23 December 2026

Run node tests/live-comp3411.mjs with Ollama running. Add --dry-run for offline checks. The default PDF is COMP3411_Assgn2 (1).pdf in Downloads. An optional path overrides it. Uses bundled PDF.js for text, separates Table 6 and checks lossless section splitting. Node may print a legacy build advisory. No PDF or response file is written. Live mode shows progress, raw AI evidence, rules and combined coverage. The workspace could not reach desktop Ollama (ETIMEDOUT), so full live inference is pending.

Offline checks passed for 14 pages and ten sections. The initial 40-item shortlist excluded implementation work. Now prioritise action verbs and use shared terms to suggest relevant prerequisites instead of attaching all work to every criterion. A single ZIP is linked to notebook and artefact preparation before portal upload, respecting existing paths. Verified 40 ordered checkpoints, 13 suggested links, seven weights totalling 25 and five submission checks including the oral. Links need human review. All 21 automated tests and typecheck passed.

### Full live failure and passage references - 23 December 2026

The desktop run took 1823 seconds. Of 93 model rows, 68 had unmatched quotes. Raw model evidence covered two of five submission checks, combined evidence all five. Seven criteria totalled 25. Validation stopped ordering before search, leaving 107 unordered checkpoints. The console summary does not identify the cause of each mismatch.

The local request now uses section-local numbered passages. The model selects an integer and the app retrieves the source and original text, rejecting invalid IDs. A valid reference guarantees text provenance only. Check that each selected passage actually supports the task. The Node benchmark accepts --quick for a single request with selected submission lines and Table 6 and prints label/evidence pairs. It checks raw selection coverage separately from the combined result. This targeted sample cannot establish full-document recall.

22 automated tests, production build, both offline PDF checks and a simulated quick run passed. The full input still takes ten requests. The workspace timed out reaching desktop Ollama. Live speed and relevance with passage IDs remain unverified.

### Focused local analysis - 23 December 2026

Fast local analysis ranks passages from the full document by submission obligations, limits, graded criteria and action verbs. It sends one selection (normally up to 20 passages in 4000 bytes) to the local model with a 12-task schema and a 1200-token generation cap. A confirmed marks table is handled in code. Rules still check the full text. The user can choose all-section analysis when details matter. Passage selection can omit requirements and is not a guarantee of coverage.

The COMP3411 focused benchmark (node tests/live-comp3411.mjs --focused) selected 20 passages in 3026 bytes including all five submission checks. The offline benchmark passed, as did 23 automated tests, typecheck and the production build. Headless Chrome using local production assets and a simulated Ollama response verified one chat request, plan acceptance and linked completion at 1/3 after reload. The live focused request timed out connecting to localhost from this workspace. No live speedup or accuracy result yet.

### Focused response handling - 23 December 2026

Desktop Ollama completed a focused request in 2m40s (HTTP 200, 770 generated tokens). The previous parser rejected the response and did not retain its body. The exact failure is unknown. Now distinguish malformed JSON, missing task lists, bad fields and invalid passage references. Keep valid rows and resolve links by original position. Report skipped rows and discarded dependency links in the UI and benchmarks without logging private response text in errors.

All 25 tests, typecheck, production build and offline focused checks passed. A simulated response with invalid evidence and dependencies yielded 15 ordered tasks and zero unmatched quotes with review warnings. The live retry from this workspace timed out reaching Ollama. Desktop confirmation remains pending.

### Focused desktop result and plan preferences - 23 December 2026

The desktop run completed in 219 seconds. All 12 AI evidence references resolved and 24 tasks were ordered. Raw selection covered two of five submission checks. The combined plan covered all five and all 25 marks. Eight prerequisite warnings, premature rubric reviews, skipped implementation overviews and false maximum constraints remained.

Focused mode now calculates links locally instead of requesting prerequisite numbers. Prefer numbered task introductions and recover skipped explicit numbered instructions when paired with a table row. Link relevant builds to tests and work to table reviews before packaging. Ignore technical maxima without submission units in rule extraction. The revised focused selection passed offline checks for task introductions 1–3 and all five submission items. The changed model request has only been simulated.

Hide AI-use restrictions in generated plans defaults on as a personal browser preference. Filter recognised prohibition language from a planning copy and generated suggestions. Preserve original notices, existing plans, manual edits and separate disclosure instructions. Wording detection is heuristic and does not establish institutional policy.

28 automated tests, TypeScript and production build passed. Chrome with simulated Ollama verified the preference was enabled, an example prohibition was excluded from the request and the accepted plan survived linked session completion and reload.

### Assignment analysis and planning prototype handoff - 23 December 2026

The full desktop run completed in 1218 seconds. All 87 returned model rows cited real passages. The model covered three of five selected submission checks and the combined draft covered all five. Seven criteria totalled 25 marks. All 94 checkpoints were ordered, but 380 edges, 42 prerequisite warnings and ten low-value opening suggestions made review difficult. Evidence matching alone cannot establish semantic accuracy.

Both modes now calculate prerequisite links locally. Table reviews use task numbers and shared words instead of linking every review to all work. Unlinked reviews wait while requirements are ready. Common administrative suggestions are filtered, with original material retained. The benchmark uses the same default AI restriction preference as the panel. Tests replayed the ten observed opening labels and checked sparse numbered links. 30 tests, typecheck, production build and offline PDF checks passed. This last revision has not been rerun live.

Personal prototype milestone complete for handoff. Use fast local analysis for normal review. Estimates remain heuristic and users should review coverage, meaning and order before acceptance. No embeddings or personal regression model have been trained. Live evaluation of student work is a separate milestone.

## Milestone 4 — agreed design
Implement local, sequential review of immutable work snapshots. Support source files, text, PDFs, notebook cells and ZIP imports without running code. Quick checks run offline. Focused and resumable multi-item reviews use local Qwen with numbered evidence. Keep uncertain findings separate from verified observations. Compare revisions, use optional prior feedback and suggest ready checkpoints. Reviews never complete work or change hallway progress. Benchmark embeddings before considering adoption. No training on private work.

### Milestone 4 implementation and handoff — 23 December 2026

Open the personal door and expand **Review my work**. Choose a complete set of files for each revision, inspect extracted passages and skipped paths, optionally paste up to 700 characters of previous feedback or an example, then save. IndexedDB version 2 preserves the doors store and adds an append-only review journal keyed by assignment, snapshot and target. Replacing the assignment deletes its journal in the same transaction. Delete review history clears all saved work and results for this assignment. Browser data is private to this origin and profile, unencrypted by the app and lost if cleared. Keep originals separately.

- app/work-import.ts reads UTF-8 source, Markdown, text, searchable PDFs via PDF.js and notebook cell sources. ZIP extraction uses @zip.js/zip.js. Limits include 100 selected files, 20 MB input and expanded data, 300 entries per ZIP and 5,000 passages. No code execution, output cells, OCR or figure interpretation. Remove private data before importing. Line references are to extracted text, including page or cell labels where available.
- app/review-checks.ts provides keyword gaps, conflict and placeholder checks and Python pattern warnings. These are heuristic prompts for inspection. Suggestions rank unfinished prerequisite-ready checkpoints by overlap, issue severity and available weights. Focus recaps link session review actions. The existing clock, explicit goal confirmation and checkpoint transitions still control progress. Stop a long review to regain session controls.
- app/reviewer.ts retrieves brief, rubric and work passages by lexical overlap and expands the query with assignment text. One shared local Qwen reviewer handles code and prose with task-specific instructions. Its structured evidence judgements are converted to labels in TypeScript after live tests exposed inconsistent model-selected verdicts. Passage IDs constrain citations to actual excerpts. They cannot ensure relevance or correctness. Performance is an uncertain qualitative band, with no calibrated grade prediction. Historical guidance is explicit pasted context only. No embeddings, automatic historical training or hosted fallback.
- app/review-panel.tsx runs offline checks on saved revisions. Focused review processes one target. Full review runs sequentially over manual criteria (or recognised marks table rows) and plan checkpoints, saving after each item. Confirm coverage manually. Add missing requirements as checkpoints. A long plan may take hours. Stop and resume skips saved items. Reimport to rerun. Renamed or changed assignment material can invalidate comparisons. Comparisons show previous assessments for matching targets under the same brief and rubric, not verified fixes.

Verification: npm test passed 39 tests. npm run build passed including TypeScript. With Chrome and Playwright on NODE_PATH, node tests/browser-review.cjs served production assets from disk and simulated Ollama. It verified two revisions, comparison, focus recap, reload and no automatic checkpoint completion. node tests/live-review.mjs tested desktop Ollama directly on a synthetic Python division-by-zero defect and a guarded revision. Both classifications passed after switching to separate evidence questions. The corrected response included an unnecessary hypothetical caveat. Later retrieval refinements leave this single-passage fixture unchanged. No real submission, extensive rubric accuracy study or live end-to-end browser inference was tested. The final Milestone 3 planning refinements still need separate live verification.

Personal prototype Milestone 4 complete.
## Milestone 5 — agreed design
Keep a cross-assignment concept profile in this browser. Offer optional practice after sessions and revision anytime. Adapt coaching and examination to independent recall. Preserve manual progress, work and the demo. Store source-specific practice separately and clear it on replacement or review deletion. Retain concept labels and outcome statistics until explicitly cleared.

### Milestone 5 implementation

- 5.1. IndexedDB v3 adds learning storage. Keep cards, citations, free text, question state and feedback under the current assignment. Keep concept names, timestamps, grades, assistance and disputes across replacements. Learning writes compare the saved door revision and a separate learning version. Clearing review history also removes the assignment deck and invalidates stale learning writes. Clear learning profile removes all practice and recall data. Storage remains local to the browser origin and is not encrypted by the app. Concept names can be sensitive. Check or edit them before grading. New completed sessions retain optional checkpoint IDs. Older sessions still use their goal and notes.
- 5.2–5.4. Open Study desk or follow Test my understanding on a recap. Select a completed session and optionally include a saved work revision. No inference on finish. app/tutor-ai.ts ranks brief, rubric and selected work passages by lexical overlap. One local Qwen call extracts a concept and generates one question, two hints, an explained answer and a transfer question with its own solution. The follow-up is precomputed, with generic follow-up hints. No continuous chat agent or streaming. Session notes provide context only. With work selected only work passages are eligible citations. Without work the reviewed assignment provides the citations. IDs establish provenance, not correct reasoning. Do not assume a work snapshot is correct. Saved practice can refer to earlier material after edits.
- Check answer uses a second local request to assess free text against the question, cited passage and proposed answer. Feedback includes a possible misconception. Uncertain grades do not count. Dispute assessment excludes the observation and recomputes the profile. Hints and reveal are saved before display. Answers in progress and standalone tutor explanations are transient. Stop tutoring cancels a request. Browser local network permission may be needed. Local requests target 127.0.0.1:11434 only, use the existing Qwen model with thinking off, a 4096-token context, up to 480 generated tokens and a six-minute timeout. No remote fallback.
- 5.5–5.6. app/learning.ts replays Bayesian Knowledge Tracing with assumed prior .25, guess .20, slip .10 and learning transition .08. Uncalibrated individual estimates. Partial and incorrect responses count as misses. Help schedules review without changing mastery. Early repeated successes cannot inflate the estimate. Independent recall schedules 1, 3, 7, 14 then 30 days. Misses reset spacing. This is a heuristic schedule, not FSRS. Difficulty prompts move from guided recall to reasoning to transfer. A lightweight graph links concepts through shared sessions and checkpoint IDs. Names match after case and whitespace normalisation. Manually align aliases before grading. Repeated-error detection uses lexical overlap between model-suggested mistakes from independent attempts. Revision can include a previous suspected error. No embeddings, model training, prerequisite inference or calibrated exam predictions.
- 5.7–5.8. Session quiz, Tutor, Revision, Oral defence and Exam share the study desk. Oral practice is text-based. Revision prioritises earliest due concepts and allows replaying cached cards without regenerating questions. After replacement only the profile survives, so new source-backed questions require relevant material. The hallway shows Revision due independently of door and pool state. Tutoring never writes work snapshots, confirms goals or changes checkpoint progress.

### Milestone 5 verification and handoff

48 automated tests and npm run build passed. After building, run node tests/browser-review.cjs with Playwright on NODE_PATH and Chrome installed. Simulated model responses verified migration from v2 retaining a review, existing review comparisons, session recap, reload, hints, reveal, independent follow-up, dispute, explanation, oral and exam generation, due indicator, revision replay, manual checkpoint control, review deletion, replacement and profile clearing. An assisted attempt initially blocked a first independent success. Fixed and regression tested.

node tests/live-tutor.mjs used synthetic Python. Direct local inference distinguished incorrect and correct explanations and explained the early return. Observed question generation took 163–201 seconds and grading 16–29 seconds in those samples. Initial generated citations pointed to a session note and later a generic rubric line. Restricted eligible IDs and reran node tests/browser-review.cjs --live-tutor with the production page served on loopback. The review setup was simulated. Real browser-to-Ollama question generation and grading passed with the correct answer and test.py lines 1–3 visible. No real student work tested. Accuracy beyond this example, retention over time and the earlier planning refinements remain unverified. Use one inference at a time on this laptop.

Milestone 5 personal prototype complete. No commit or push.

## Milestone 6 - agreed design
Keep the Next.js hallway and manual timer. Opt in per personal session to a Chrome extension and Windows native messaging helper. Analyse active Chrome tab titles locally and transiently, count relevant research fully, leave uncertain time editable and preserve explicit checkpoint and tutoring decisions. No screen capture, input logging, hosted service or continuous Ollama. Use lightweight context rules first, evaluate personal classification from explicit corrections and defer heavier models until measured. Test privacy, disconnection, recovery, resource use and manual regressions.

### Milestone 6 implementation and setup · 24 December 2026

- The personal door offers Monitor this session for either a checkpoint or a free goal. Manual mode is still the default. The prepared hallway is unchanged. Optional editor/office approvals and exact research/exclusion hostnames last until reload or finish. Confirm again in Windows before collection. Reconnect explicitly after reload. Use one tab for a session.
- monitor/extension is an unpacked Chrome MV3 extension. The tabs permission can expose tab metadata, so install only in a trusted profile. The bridge accepts only the top-level local app on http://localhost:3000 or http://127.0.0.1:3000. Keep using the same origin and browser profile for saved data. The extension requests the active tab in a focused normal window only after a Chrome foreground sample. It matches transient title tokens against up to 48 goal, course, assignment title and linked evidence terms. Only categories and a capped overlap count return. No page bodies, history, screenshots, typed content or raw title/URL journal. Sensitive hostname filters are incomplete. Explicitly exclude personal domains or stop monitoring before private activity. Chrome may provide the active tab URL and title together even when matching is skipped.
- monitor/Focus.cs uses .NET Framework, WinForms, native messaging and a Windows confirmation dialog. Every three seconds it checks elapsed idle time, foreground process category and connection health. The helper has no network listener. Session lock or suspend requests pause. A lost port or expired acknowledgement stops the helper. Tray Stop monitoring ends observation but leaves the elapsed clock running. Tray Pause also requests a timer pause. If a review or tutor owns the save controls, monitoring stops and the timer may need manual pausing. The reminder offers dismissal, research correction or a break. It does not forcibly switch applications.
- app/attention.ts uses deterministic matching and duration rules. Three minutes without input suggests idle, which can include reading. Brief diversions under 30 seconds remain uncertain. Three continuous minutes classified off task trigger a reminder with an adjustable cooldown. Direct work and research contribute equally to cumulative 15-minute pools. Missing coverage stays unknown. Correct intervals before finishing. A correction applies to a whole interval. Consecutive identical categories may combine different activities. Foreground activity cannot verify effort or achievement.
- Assignment-specific online logistic regression uses category indicators and overlap. Only explicit eligible binary corrections at finish train it. Predictions affect ambiguous zero-match contexts after at least four positive and four negative observations and a score outside 0.18–0.82. Scores are uncalibrated. No embeddings, HMM, RL, OCR or continuous model inference. No accuracy claim on real behaviour. The existing recap links the tutor to the session and checkpoint. No monitoring signal updates mastery or marks a task complete.
- While active, compact category intervals and correction flags use origin-local localStorage keyed by session ID to avoid changing the door revision every three seconds. Finish writes aggregate times, earned credit and personal weights with the existing IndexedDB session and deletes the temporary key. Browser storage is unencrypted. Clear monitoring data removes summaries and weights, keeping earned credit, elapsed duration, notes and goals. Replacement clears assignment-specific data. No migration required for past manual sessions.

#### Windows setup

1. In Chrome open chrome://extensions, enable Developer mode, choose Load unpacked and select the repository's monitor\extension directory. Copy the 32-letter extension ID.
2. From the repository in PowerShell run .\monitor\setup.ps1 -ExtensionId (Read-Host 'Paste extension ID'). This compiles the helper, writes monitor\bin\host.json and registers the host for this Windows user only. Re-run after moving the repository or changing the extension ID. To unregister run .\monitor\setup.ps1 -Remove and remove the extension in Chrome.
3. Run npm run dev on port 3000 or npm run start after a production build. Use the existing saved origin. Open the personal door, select Monitor this session, start and confirm in Windows. Check tray visibility, editor and Chrome classification, three-minute reminders, reading corrections, pause, resume, lock, disconnect and finish. Compare reported time against a manually timed session.
4. npm test and npm run build cover the application. node tests/native-focus.cjs checks the compiled native host without starting collection. With Playwright on NODE_PATH and CHROME_TEST pointing to Chrome for Testing, node tests/browser-focus.cjs --native checks the installed native ping then uses simulated samples with a real unpacked extension in an isolated browser. Omit --native to test without registration. node tests/browser-review.cjs covers review and tutor regressions.

#### Verification and outstanding live check

58 automated tests and the production build passed. Windows blocked cleanup of old .next output, so generated caches were moved to temporary storage before rebuilding. Chrome for Testing loaded the unpacked extension and verified real active-title matching against a routed synthetic page, pause, reload, correction, disconnect, finish and clearing with a simulated native feed. The existing browser review/tutor regression suite passed with simulated model responses. No Ollama inference is required by monitoring. The .NET helper compiled. Windows exposed the foreground handle and idle API. A direct framed native ping, response and disconnect passed. One ping-only working set sample was 38.9 MiB, not a sustained resource benchmark.

The managed workspace denied registry access when attempting to register the native host. Registration and installation into the personal Chrome profile are pending. The installed Chrome-to-helper connection, actual foreground category accuracy, reminder card, lock/suspend, long-running CPU/memory use and personalised accuracy still need a real monitored session. Implementation ready for desktop verification. Do not call Milestone 6 fully verified yet. No commit or push.

### Milestone 6 desktop update
Adrian confirmed Windows registration succeeded and the local server started. The live monitoring checks above remain open.

## Milestone 7 - Windows desktop packaging (planned)

Launch After Hours from a desktop or Start menu shortcut in its own window without manually opening PowerShell. Preserve the pixel-art hallway, existing assignments, history, tutoring and optional Chrome monitoring.

- Evaluate Tauri against a lightweight launcher using the existing Chrome profile. Verify the Chrome extension connection and access to existing IndexedDB data before choosing. Provide a tested migration path if storage changes.
- Support minimise to tray, explicit quit and optional launch at sign-in. Starting the app must never start monitoring. Keep monitoring limited to explicitly authorised sessions.
- Test installation, restart, upgrade and uninstall on Windows. Verify saved progress, local Ollama access, reminders, shutdown and resource use on the 8 GB laptop.

Packaging is separate from Milestone 6 and has not started.

### Milestone 6 installed connection check
Ten attention tests, the browser test with simulated native samples and the direct native ping passed. The isolated Chrome for Testing process could not find the registered host. In Adrian's regular Chrome profile a temporary localhost diagnostic reached the installed extension and received ready from the Windows helper. The Focus.exe prompt appeared. The diagnostic stopped at its timeout without receiving activity samples. This verifies the installed connection up to consent only. Foreground and idle sampling, real reminders and time accounting after consent remain unverified.

Live rerun in regular Chrome received ready and four Windows samples after approval, then stopped automatically. All four were outside the study category. The diagnostic deliberately hid other category names. A reminder was requested directly but its appearance was not verified. Still need controlled foreground recognition, real three-minute distraction and idle behaviour and recap verification. No assignment data changed.

### Milestone 6 timed live verification
A temporary localhost diagnostic used the installed Chrome extension, Windows helper and transpiled app/attention.ts functions. After consent, 146 samples showed study at 0s, Reddit public text page as social distraction at 9s, a reminder request at 189s (180.4s of continuous distraction), return to study at 204s and idle at 433s. Automatic stop confirmed. Totals were 219.357s work, 183.400s distraction, 30.008s unknown and 3.009s idle. Idle is prospective. The initial three minutes without input can count as work, so pause for breaks or correct intervals. The request was observed, but the native reminder window was not independently confirmed. No personal session was saved. Actual saved recap and tray interactions were not exercised in this run. Temporary page removed.

### Milestone 6 personal prototype handoff · 24 December 2026

Complete for the personal prototype. Next chat can start Milestone 7. No commit or push.

- node tests/reminder-check.cjs compiles tests/ReminderCheck.cs and loads the installed build from monitor/bin/Focus.exe in separate test processes. With foreground polling disabled and synthetic acknowledgements, Windows reported a visible topmost form inside the working area with a nonblank render and three buttons. Duplicate prevention, return-to-work dismissal, Dismiss, Research, Take a break, tray timer, tray pause and stop, framed messages and expired 12-second lease shutdown passed. This checks the actual WinForms controls separately from the previous live reminder request.
- node tests/browser-focus.cjs --timed ran in isolated Chrome with the real unpacked extension, simulated native samples and a controlled clock. No pool before 15 productive minutes, one at 15 minutes, one reminder at three continuous distraction minutes, a research correction, a simulated tray pause and one training example passed. After reload the saved recap showed 18m 6s focused out of 21m 6s elapsed, including 3m 6s research, plus 1m idle and 2m paused. Temporary intervals cleared. The ordinary browser focus suite, direct native test and all 58 automated tests passed again. No personal assignment changed.
- Limits remain. Prior live foreground and idle results and isolated reminder/recap checks are complementary, not a single uninterrupted end-to-end run. Physical lock/suspend, extended resource use and prediction accuracy on personal work remain unmeasured. The first three idle minutes may count towards credit. Use pause or correct intervals. No live AI calls required.

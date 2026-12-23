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

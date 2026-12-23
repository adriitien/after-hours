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

import assert from "node:assert/strict";
import test from "node:test";
import { blockMs, dispatch, elapsed, litPools, loadRun, storageKey } from "../app/demo-state.ts";

function savedBrowser(snapshot = new Map()) {
  return {
    getItem: key => snapshot.get(key) ?? null,
    setItem: (key, value) => snapshot.set(key, value),
    reload: () => savedBrowser(new Map(snapshot)),
  };
}

test("the prepared run survives reload through session, recap, quiz and ending", () => {
  let storage = savedBrowser();
  dispatch(storage, { type: "start", id: "session1", now: 100 });
  assert.equal(elapsed(loadRun(storage.reload()), 2100), 2000);
  dispatch(storage, { type: "prepare", id: "session1", now: 2100 });
  const checkpoint = dispatch(storage, { type: "confirm" });
  storage = storage.reload();
  assert.deepEqual(loadRun(storage), checkpoint);
  assert.equal(elapsed(checkpoint, 2300), blockMs);
  assert.equal(litPools(checkpoint), 0);

  const recap = dispatch(storage, { type: "finish", id: "session1", now: 2500 });
  storage = storage.reload();
  assert.deepEqual(loadRun(storage), recap);
  assert.equal(litPools(recap), 1);
  dispatch(storage, { type: "quiz" });
  dispatch(storage, { type: "answer", question: 0, choice: 0 });
  storage = storage.reload();
  assert.deepEqual(loadRun(storage).answers, [0, null, null]);
  assert.equal(dispatch(storage, { type: "submit" }).stage, "quiz");
  dispatch(storage, { type: "answer", question: 1, choice: 1 });
  dispatch(storage, { type: "answer", question: 2, choice: 2 });
  assert.equal(dispatch(storage, { type: "submit" }).stage, "results");
  const ending = dispatch(storage, { type: "ending" });
  assert.deepEqual(loadRun(storage.reload()), ending);
  assert.equal(litPools(ending), 1);
  assert.deepEqual(dispatch(storage, { type: "finish", id: "session1", now: 3000 }), ending);
});

test("duplicate finish from a reloaded or stale view preserves the original completion", () => {
  const first = savedBrowser();
  dispatch(first, { type: "start", id: "session1", now: 100 });
  dispatch(first, { type: "prepare", id: "session1", now: 110 });
  dispatch(first, { type: "confirm" });
  assert.equal(litPools(dispatch(first, { type: "finish", id: "other", now: 120 })), 0);
  const recap = dispatch(first, { type: "finish", id: "session1", now: 130 });
  const second = first.reload();
  const original = second.getItem(storageKey);
  assert.deepEqual(dispatch(second, { type: "finish", id: "session1", now: 200 }), recap);
  assert.equal(second.getItem(storageKey), original);
  assert.equal(litPools(loadRun(second)), 1);
});

test("a failed save allows the original finish action to be retried", () => {
  const storage = savedBrowser();
  dispatch(storage, { type: "start", id: "session1", now: 100 });
  dispatch(storage, { type: "prepare", id: "session1", now: 110 });
  dispatch(storage, { type: "confirm" });
  const finish = { type: "finish", id: "session1", now: 120 };
  assert.throws(() => dispatch({ ...storage, setItem() { throw new Error("Storage full"); } }, finish));
  assert.equal(loadRun(storage).stage, "session");
  assert.equal(litPools(dispatch(storage, finish)), 1);
});

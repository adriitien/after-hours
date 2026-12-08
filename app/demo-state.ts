import { assignment } from "./demo-content.ts";

export const storageKey = "after-hours.demo.v1";
export const blockMs = 15 * 60_000;

export type Run = {
  version: 1;
  assignmentId: string;
  doorId: string;
  id: string;
  startedAt: number;
  preparedAt: number | null;
  confirmed: boolean;
  draft: string;
  stage: "session" | "recap" | "quiz" | "results" | "ending";
  completion: { sessionId: string; finishedAt: number } | null;
  answers: Array<number | null>;
};

export type Action =
  | { type: "start"; id: string; now: number }
  | { type: "prepare" | "finish"; id: string; now: number }
  | { type: "confirm" | "quiz" | "submit" | "ending" }
  | { type: "answer"; question: number; choice: number };

export function litPools(run: Run | null) {
  return run?.completion ? 1 : 0;
}

export function transition(run: Run | null, action: Action): Run | null {
  if (!run) {
    if (action.type !== "start") return null;
    return {
      version: 1, assignmentId: assignment.id, doorId: assignment.door,
      id: action.id, startedAt: action.now, preparedAt: null, confirmed: false,
      draft: "", stage: "session", completion: null,
      answers: assignment.questions.map(() => null),
    };
  }
  switch (action.type) {
    case "prepare":
      if (run.stage !== "session" || run.id !== action.id || run.preparedAt !== null) return run;
      return { ...run, preparedAt: action.now, draft: assignment.draft };
    case "confirm":
      if (run.stage !== "session" || run.preparedAt === null || run.confirmed) return run;
      return { ...run, confirmed: true };
    case "finish":
      if (run.id !== action.id || run.stage !== "session" || run.completion || !run.confirmed) return run;
      return { ...run, stage: "recap", completion: { sessionId: run.id, finishedAt: action.now } };
    case "quiz":
      return run.stage === "recap" ? { ...run, stage: "quiz" } : run;
    case "answer": {
      const question = assignment.questions[action.question];
      if (run.stage !== "quiz" || !question || !Number.isInteger(action.choice) ||
          action.choice < 0 || action.choice >= question.choices.length) return run;
      return { ...run, answers: run.answers.map((value, index) => index === action.question ? action.choice : value) };
    }
    case "submit":
      return run.stage === "quiz" && run.answers.every(value => value !== null)
        ? { ...run, stage: "results" } : run;
    case "ending":
      return run.stage === "results" ? { ...run, stage: "ending" } : run;
    default:
      return run;
  }
}

export type StoragePort = Pick<Storage, "getItem" | "setItem">;

export function loadRun(storage: StoragePort): Run | null {
  const encoded = storage.getItem(storageKey);
  if (encoded === null) return null;
  const run = JSON.parse(encoded) as Run | null;
  if (!run || run.version !== 1 || run.assignmentId !== assignment.id ||
      run.doorId !== assignment.door || typeof run.id !== "string" ||
      !Number.isFinite(run.startedAt) || !["session", "recap", "quiz", "results", "ending"].includes(run.stage) ||
      !Array.isArray(run.answers) || run.answers.length !== assignment.questions.length ||
      run.answers.some((value, index) => value !== null &&
        (!Number.isInteger(value) || value < 0 || value >= assignment.questions[index].choices.length)) ||
      typeof run.draft !== "string" || typeof run.confirmed !== "boolean" ||
      (run.preparedAt !== null && !Number.isFinite(run.preparedAt)) ||
      (run.confirmed && run.preparedAt === null) ||
      (run.stage === "session" ? run.completion !== null :
        !run.confirmed || run.completion?.sessionId !== run.id || !Number.isFinite(run.completion?.finishedAt)) ||
      (["results", "ending"].includes(run.stage) && run.answers.includes(null))) {
    throw new Error("Invalid demo progress.");
  }
  return run;
}

export function dispatch(storage: StoragePort, action: Action): Run | null {
  const current = loadRun(storage);
  const next = transition(current, action);
  if (next !== current) storage.setItem(storageKey, JSON.stringify(next));
  return next;
}

export function elapsed(run: Run, now: number) {
  if (run.preparedAt !== null) return blockMs;
  return Math.min(blockMs, Math.max(0, now - run.startedAt));
}

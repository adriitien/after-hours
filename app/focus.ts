import { changePlan, type PlanAction } from "./checkpoints.ts";
import type { RecordV1 } from "./import-model";

type Session = { checkpointId?: string; id: string; goal: string; started: number; banked: number; since: number | null };
type Outcome = { done: string; next: string; confirmed: boolean };
export type Completion = Outcome & { checkpointId?:string; id: string; goal: string; started: number; finished: number; duration: number };
export type Focus = { active?: Session; history: Completion[] };
export type FocusAction =
  | { type: "plan"; action: PlanAction }
  | { type: "start"; checkpointId?: string; id: string; goal: string }
  | { type: "pause" | "resume"; id: string }
  | ({ type: "finish"; id: string } & Outcome);

export function duration(session: Session | undefined, now: number) {
  if (!session) return 0;
  return session.banked + (session.since === null ? 0 : Math.max(0, now - session.since));
}

export function totals(focus: Focus | undefined, now: number) {
  const history = focus?.history ?? [];
  const ms = history.reduce((sum, item) => sum + item.duration, duration(focus?.active, now));
  return { ms, pools: Math.floor(ms / 900000), confirmed: history.filter(item => item.confirmed).length };
}

export function transition(record: RecordV1, action: FocusAction, now: number): RecordV1 {
  const {active, history} = record.focus ?? { history: [] };
  const plan = record.plan ?? [];
  if (action.type === "plan") {
    if (active) throw new Error("Finish the current session first.");
    const changed = changePlan(plan, action.action);
    return changed === plan ? record : {...record, plan: changed, revision: record.revision + 1};
  }
  if (history.some(item => item.id === action.id)) return record;
  function update(focus: Focus, updatedPlan = record.plan) {
    return { ...record, plan: updatedPlan, revision: record.revision + 1, focus };
  }
  if (action.type === "start") {
    if (active || !action.goal.trim()) throw new Error("Choose one focus goal.");
    const checkpoint = plan.find(item => item.id === action.checkpointId);
    if (action.checkpointId !== undefined && (!checkpoint || checkpoint.complete)) {
      throw new Error("Choose an unfinished checkpoint.");
    }
    return update({history, active: {id: action.id, checkpointId: checkpoint?.id, goal: checkpoint?.label ?? action.goal.trim(), started: now, banked: 0, since: now}});
  }
  if (!active || active.id !== action.id) throw new Error("Session changed.");
  const elapsed = duration(active, now);
  if (action.type === "finish") {
    if (!action.done.trim()) throw new Error("Add a progress note.");
    const updated = action.confirmed && active.checkpointId
      ? changePlan(plan, {type:"check", id:active.checkpointId, complete:true})
      : record.plan;
    return update({history: [...history, {
      id: active.id, checkpointId: active.checkpointId, goal: active.goal, started: active.started, finished: now, duration: elapsed,
      done: action.done.trim(), next: action.next.trim(), confirmed: action.confirmed
    }]}, updated);
  }
  const pause = action.type === "pause";
  if (pause === (active.since === null)) return record;
  return update({history, active: {...active, banked: elapsed, since: pause ? null : now}});
}

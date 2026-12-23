export type Checkpoint = { id: string; label: string; complete: boolean; detail?: import("./planner").Task & { unit: "marks" | "%" } };
export type PlanAction =
  | { type: "add"; items: Checkpoint[] }
  | { type: "check"; id: string; complete: boolean }
  | { type: "remove"; id: string };

export function progress(plan: Checkpoint[] = []) {
  const count = plan.filter(item => item.complete).length;
  const fraction = plan.length ? count / plan.length : 0;
  return { count, fraction, percent: Math.floor(100 * count / (plan.length || 1)) };
}

export function changePlan(plan: Checkpoint[], action: PlanAction): Checkpoint[] {
  if (action.type === "add") {
    const ids = new Set(plan.map(item => item.id));
    const labels = new Set(plan.map(item => item.label.toLowerCase()));
    const additions = action.items.filter(item => {
      const label = item.label.trim().toLowerCase();
      if (!item.id || !label || ids.has(item.id) || labels.has(label)) return false;
      ids.add(item.id);
      labels.add(label);
      return true;
    }).map(item => ({id: item.id, label: item.label.trim(), complete: false}));
    return additions.length ? [...plan, ...additions] : plan;
  }
  const current = plan.find(item => item.id === action.id);
  if (!current) return plan;
  if (action.type === "remove") return plan.filter(item => item.id !== action.id);
  if (current.complete === action.complete) return plan;
  return plan.map(item => item.id === action.id ? {...item, complete: action.complete} : item);
}

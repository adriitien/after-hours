import type { Checkpoint } from "./checkpoints";
import type { Focus } from "./focus";

export type Part = "brief" | "rubric";
export type Section = { text: string; filename: string; pages: number[]; reviewed: boolean };
export type Criterion = { label: string; score: string; page: string };
export type Draft = Record<Part, Section> & {
  title: string; course: string; due: string;
  criteria: Criterion[]; unit: "marks" | "%"; total: string;
};
export type RecordV1 = Draft & { plan?: Checkpoint[]; focus?: Focus; version: 1; id: string; revision: number; doorId: string };

export function emptyDraft(): Draft {
  const section = () => ({ text: "", filename: "", pages: [], reviewed: false });
  return { title: "", course: "", due: "", brief: section(), rubric: section(),
    criteria: [], unit: "marks", total: "" };
}

export function editSection(draft: Draft, part: Part, changes: Partial<Omit<Section, "reviewed">>): Draft {
  return { ...draft, [part]: { ...draft[part], ...changes, reviewed: false } };
}

export function issues(d: Draft) {
  const errors: string[] = [];
  if (!d.title.trim()) errors.push("Enter an assignment title.");
  for (const part of ["brief", "rubric"] as const) {
    if (!d[part].text.trim()) errors.push("Add the " + part + " text.");
    else if (!d[part].reviewed) errors.push("Confirm the " + part + " review.");
  }
  if (d.criteria.some(c => !c.label.trim() ||
    (c.score && (!Number.isFinite(+c.score) || +c.score < 0)) ||
    (c.page && (!Number.isSafeInteger(+c.page) || +c.page < 1 ||
      (d.rubric.pages.length && !d.rubric.pages.includes(+c.page)))))) {
    errors.push("Check criterion names, non-negative scores and rubric page numbers.");
  }
  if (d.unit === "marks" && d.total && !(+d.total > 0)) errors.push("Enter a positive total.");
  return errors;
}

export function totalWarning(d: Draft) {
  const expected = d.unit === "%" ? 100 : Number(d.total);
  if (!expected || !d.criteria.length) return "";
  if (d.criteria.some(c => !c.score)) return "Some scores are missing. Check the total manually.";
  const sum = d.criteria.reduce((n, c) => n + Number(c.score), 0);
  return Math.abs(sum - expected) > 1e-8 ? "Criteria add up to " + sum + " of " + expected + "." : "";
}

export function prepare(d: Draft, doorId: string, previous: RecordV1 | null, replace: boolean): RecordV1 {
  const errors = issues(d);
  if (errors.length) throw new Error(errors.join(" "));
  return { ...structuredClone(d), title: d.title.trim(), version: 1, doorId,
    plan: replace ? undefined : previous?.plan,
    focus: replace ? undefined : previous?.focus,
    id: previous && !replace ? previous.id : crypto.randomUUID(),
    revision: (previous?.revision ?? 0) + 1 };
}

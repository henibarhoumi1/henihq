// Training arithmetic: estimated max, records, what to lift next, which day is next.

export interface PlanSet {
  reps: number;
  weight: number;
}
export interface PlanItem {
  ex: string;
  rest: number;
  note?: string;
  sets: PlanSet[];
}
export interface LoggedSet {
  id: string;
  session_id: string;
  ex: string;
  item_no: number;
  set_no: number;
  weight: number;
  reps: number;
  kind: "warmup" | "work";
  done_at: string;
}

/** Epley estimate of a one-rep max. One rep is itself. */
export function e1rm(weight: number, reps: number): number {
  if (reps <= 0 || weight <= 0) return 0;
  if (reps === 1) return weight;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

export function bestOf(sets: Pick<LoggedSet, "weight" | "reps" | "kind">[]) {
  let best = { weight: 0, reps: 0, e: 0 };
  for (const s of sets) {
    if (s.kind === "warmup") continue;
    const e = e1rm(Number(s.weight), s.reps);
    if (e > best.e) best = { weight: Number(s.weight), reps: s.reps, e };
  }
  return best;
}

/** Sets from this session that beat every earlier estimate for their exercise. */
export function records(
  session: LoggedSet[],
  before: Record<string, number>,
): { ex: string; weight: number; reps: number; e: number }[] {
  const out: Record<string, { ex: string; weight: number; reps: number; e: number }> = {};
  for (const s of session) {
    if (s.kind === "warmup") continue;
    const e = e1rm(Number(s.weight), s.reps);
    const bar = Math.max(before[s.ex] ?? 0, out[s.ex]?.e ?? 0);
    if (e > bar && (before[s.ex] ?? 0) > 0) out[s.ex] = { ex: s.ex, weight: Number(s.weight), reps: s.reps, e };
  }
  return Object.values(out);
}

/**
 * What to put on the bar for set n: what you did on set n last time; if you hit every target rep across
 * all sets last time, a small step up (2.5 kg, or 1 kg under 10 kg); otherwise the plan.
 */
export function suggest(plan: PlanSet | undefined, last: LoggedSet[], setNo: number): PlanSet {
  const work = last.filter((s) => s.kind === "work").sort((a, b) => a.set_no - b.set_no);
  const fallback = plan ?? { reps: 10, weight: 0 };
  if (!work.length) return fallback;
  const same = work.find((s) => s.set_no === setNo) ?? work[work.length - 1];
  const target = plan?.reps ?? same.reps;
  const allHit = work.every((s) => s.reps >= target);
  const w = Number(same.weight);
  const step = w < 10 ? 1 : 2.5;
  return { reps: target, weight: allHit && w > 0 ? Math.round((w + step) * 2) / 2 : w };
}

/** The workout after the one you did last, in your order. */
export function nextWorkout<T extends { id: string; position: number }>(
  workouts: T[],
  lastWorkoutId: string | null,
): T | null {
  if (!workouts.length) return null;
  const sorted = [...workouts].sort((a, b) => a.position - b.position);
  const i = sorted.findIndex((w) => w.id === lastWorkoutId);
  return sorted[(i + 1) % sorted.length] ?? sorted[0];
}

export const volume = (sets: Pick<LoggedSet, "weight" | "reps" | "kind">[]) =>
  Math.round(sets.filter((s) => s.kind === "work").reduce((t, s) => t + Number(s.weight) * s.reps, 0));

export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function minutesBetween(a: string, b: string | null): number {
  return Math.max(0, Math.round(((b ? Date.parse(b) : Date.now()) - Date.parse(a)) / 60000));
}

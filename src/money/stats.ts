// Numbers for the money dashboard and the statistics page. Done entries only, in TND, transfers left out
// (moving money between your own accounts is neither income nor spending).
import type { Recurring } from "@/lib/api";
import { iso, lastMonths, mil, monthlySeries, toTnd, type Entry } from "@/lib/money";

export type Period = "month" | "quarter" | "year";

/** The period containing `anchor`, shifted by `offset` periods: its dates, name and month keys. */
export function periodOf(
  kind: Period,
  anchor: Date,
  offset = 0,
): { from: string; to: string; label: string; months: string[] } {
  const y = anchor.getFullYear(),
    m = anchor.getMonth();
  const span = kind === "month" ? 1 : kind === "quarter" ? 3 : 12;
  const startMonth = kind === "month" ? m : kind === "quarter" ? Math.floor(m / 3) * 3 : 0;
  const start = new Date(y, startMonth + offset * span, 1);
  const end = new Date(start.getFullYear(), start.getMonth() + span, 0);
  const months = lastMonths(span, end);
  const label =
    kind === "month"
      ? start.toLocaleDateString("en-GB", { month: "long", year: "numeric" })
      : kind === "quarter"
        ? `Q${Math.floor(start.getMonth() / 3) + 1} ${start.getFullYear()}`
        : String(start.getFullYear());
  return { from: iso(start), to: iso(end), label, months };
}

const inRange = (e: Entry, from: string, to: string) =>
  e.status === "done" && !!e.done_on && e.done_on >= from && e.done_on <= to && e.kind !== "transfer";

export function totals(
  entries: Entry[],
  from: string,
  to: string,
): { inn: number; out: number; kept: number; rate: number | null } {
  let inn = 0,
    out = 0;
  for (const e of entries)
    if (inRange(e, from, to)) {
      if (e.kind === "in") inn += toTnd(e);
      else out += toTnd(e);
    }
  return {
    inn: mil(inn),
    out: mil(out),
    kept: mil(inn - out),
    rate: inn > 0 ? Math.round(((inn - out) / inn) * 100) : null,
  };
}

/** Totals per key (category, hat, account…), biggest first, with each one's share in percent. */
export function groupBy(
  entries: Entry[],
  from: string,
  to: string,
  kind: "in" | "out",
  key: (e: Entry) => string | null,
): { key: string | null; total: number; share: number; count: number }[] {
  const t = new Map<string | null, { total: number; count: number }>();
  for (const e of entries) {
    if (!inRange(e, from, to) || e.kind !== kind) continue;
    const k = key(e);
    const cur = t.get(k) ?? { total: 0, count: 0 };
    t.set(k, { total: cur.total + toTnd(e), count: cur.count + 1 });
  }
  const sum = [...t.values()].reduce((s, x) => s + x.total, 0);
  return [...t.entries()]
    .map(([k, v]) => ({
      key: k,
      total: mil(v.total),
      count: v.count,
      share: sum ? Math.round((v.total / sum) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.total - a.total);
}

/** Change from `before` to `now` in percent, or null when there's nothing to compare with. */
export function change(now: number, before: number): number | null {
  if (!before) return null;
  return Math.round(((now - before) / Math.abs(before)) * 1000) / 10;
}

/** Best and worst month by what you kept, among months that had any money moving. */
export function bestWorst(entries: Entry[], months: string[]) {
  const s = monthlySeries(entries, months).filter((x) => x.inn || x.out);
  if (!s.length) return null;
  const sorted = [...s].sort((a, b) => b.net - a.net);
  const avgOut = mil(s.reduce((t, x) => t + x.out, 0) / s.length);
  const avgIn = mil(s.reduce((t, x) => t + x.inn, 0) / s.length);
  return { best: sorted[0], worst: sorted[sorted.length - 1], avgOut, avgIn, months: s.length };
}

/** What a recurring payment costs a month, in its currency. */
export const perMonth = (r: Pick<Recurring, "amount" | "every">) =>
  mil(Number(r.amount) * (r.every === "week" ? 52 / 12 : r.every === "year" ? 1 / 12 : 1));

/** Days from `today` to `day` (negative when past). */
export function daysUntil(day: string, today: string): number {
  const [a, b] = [day, today].map((d) => {
    const [y, m, x] = d.split("-").map(Number);
    return Date.UTC(y, m - 1, x);
  });
  return Math.round((a - b) / 864e5);
}

// Money arithmetic. Everything that can be wrong about money is here, tested, and nowhere else.

export type Hat = "personal" | "freelance" | "gecko" | "agency";
export const HATS: { id: Hat; name: string }[] = [
  { id: "freelance", name: "Freelance" },
  { id: "gecko", name: "Gecko" },
  { id: "agency", name: "Agency work" },
  { id: "personal", name: "Personal" },
];

export interface Entry {
  id: string;
  kind: "in" | "out" | "transfer";
  status: "planned" | "done";
  title: string;
  amount: number;
  currency: string;
  rate_to_tnd: number;
  account_id: string | null;
  to_account_id: string | null;
  to_amount: number | null;
  category_id: string | null;
  hat: Hat;
  contact_id: string | null;
  method: string;
  due_on: string | null;
  done_on: string | null;
  note: string;
  receipts: string[];
  invoice_id: string | null;
  recurring_id?: string | null;
}

export interface Account {
  id: string;
  name: string;
  detail: string;
  kind: "bank" | "cash" | "wallet" | "foreign" | "savings";
  currency: string;
  opening_balance: number;
  archived: boolean;
  position: number;
  icon?: string;
}

export interface Bucket {
  name: string;
  pct: number;
  locked?: boolean;
  category_id?: string;
}

/** Rounds to millimes. */
export const mil = (n: number) => Math.round(n * 1000) / 1000;

/** Today's rate to TND for a currency, from settings.fx. */
export function rateOf(currency: string, fx: Record<string, number>): number {
  if (currency === "TND") return 1;
  const r = Number(fx[currency]);
  return r > 0 ? r : 1;
}

export const toTnd = (e: Pick<Entry, "amount" | "rate_to_tnd">) => mil(Number(e.amount) * Number(e.rate_to_tnd || 1));

const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const nf3 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const nf2 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Whole numbers for overviews: 12,480. */
export const fmt = (n: number) => nf0.format(Math.round(n));
/** Exact amounts, decimals only when they mean something: 12,480 · 210.500 TND · 12.99 €. */
export const fmtExact = (n: number, currency = "TND") =>
  Math.abs(n - Math.round(n)) < 0.0005 ? nf0.format(Math.round(n)) : (currency === "TND" ? nf3 : nf2).format(n);
/** Exact amounts with every decimal, for documents (invoices, quotes). */
export const fmtFull = (n: number, currency = "TND") => (currency === "TND" ? nf3 : nf2).format(n);
export const sym = (c: string) => (c === "EUR" ? "€" : c === "USD" ? "$" : c);

export function monthBounds(d = new Date()): { from: string; to: string } {
  const from = new Date(d.getFullYear(), d.getMonth(), 1);
  const to = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return { from: iso(from), to: iso(to) };
}
export function iso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** In and out of a month, in TND, done entries only; transfers don't count. */
export function monthTotals(entries: Entry[], from: string, to: string) {
  let inn = 0,
    out = 0,
    expectedIn = 0,
    billsLeft = 0;
  for (const e of entries) {
    if (e.kind === "transfer") continue;
    const day = e.status === "done" ? e.done_on : e.due_on;
    if (!day || day < from || day > to) continue;
    const v = toTnd(e);
    if (e.status === "done") e.kind === "in" ? (inn += v) : (out += v);
    else e.kind === "in" ? (expectedIn += v) : (billsLeft += v);
  }
  return { inn: mil(inn), out: mil(out), expectedIn: mil(expectedIn), billsLeft: mil(billsLeft) };
}

/**
 * Safe to spend: what's in the accounts (TND value), minus bills planned before the next expected payment
 * (or within 30 days when none is expected), minus the cushion, minus this month's savings share not yet
 * moved to goals. Never below zero.
 */
export function safeToSpend(opts: {
  totalTnd: number;
  planned: Entry[];
  today: string;
  buffer: number;
  savingsStillToSet: number;
}): { amount: number; until: string | null; untilTitle: string | null } {
  const ins = opts.planned
    .filter((e) => e.kind === "in" && e.status === "planned" && e.due_on && e.due_on >= opts.today)
    .sort((a, b) => (a.due_on! < b.due_on! ? -1 : 1));
  const next = ins[0] ?? null;
  const horizon = next?.due_on ?? iso(new Date(Date.parse(opts.today) + 30 * 864e5));
  const bills = opts.planned
    .filter((e) => e.kind === "out" && e.status === "planned" && (e.due_on ?? opts.today) <= horizon)
    .reduce((s, e) => s + toTnd(e), 0);
  const amount = Math.max(0, mil(opts.totalTnd - bills - opts.buffer - Math.max(0, opts.savingsStillToSet)));
  return { amount, until: next?.due_on ?? null, untilTitle: next?.title ?? null };
}

/**
 * Moves one slider and lets the others absorb the difference in proportion, so the whole stays at 100.
 * Locked buckets never move. Integers only.
 */
export function rebalance(buckets: Bucket[], index: number, value: number): Bucket[] {
  const fixed = buckets.reduce((s, b, j) => s + (b.locked && j !== index ? b.pct : 0), 0);
  const v = Math.max(0, Math.min(100 - fixed, Math.round(value)));
  const room = 100 - fixed - v;
  const others = buckets.map((b, j) => (j !== index && !b.locked ? b.pct : 0));
  const total = others.reduce((s, x) => s + x, 0);
  const free = others.filter((_, j) => j !== index && !buckets[j].locked).length;
  const next = buckets.map((b, j) => {
    if (j === index) return { ...b, pct: v };
    if (b.locked) return b;
    const share = total > 0 ? (b.pct * room) / total : free ? room / free : 0;
    return { ...b, pct: Math.max(0, Math.round(share)) };
  });
  let drift = 100 - next.reduce((s, b) => s + b.pct, 0);
  // Settle rounding on the biggest movable buckets.
  const order = next
    .map((b, j) => ({ j, p: b.pct }))
    .filter(({ j }) => j !== index && !next[j].locked)
    .sort((a, b) => b.p - a.p);
  for (let k = 0; drift !== 0 && order.length; k = (k + 1) % order.length) {
    const j = order[k].j;
    const step = drift > 0 ? 1 : -1;
    if (next[j].pct + step < 0) {
      if (order.every(({ j: x }) => next[x].pct === 0)) break;
      continue;
    }
    next[j] = { ...next[j], pct: next[j].pct + step };
    drift -= step;
  }
  return next;
}

/** Months to reach a goal at the average monthly pace of the last moves. */
export function goalPace(target: number, saved: number, moves: { amount: number; on_date: string }[], today: string) {
  const left = Math.max(0, target - saved);
  if (left === 0) return { left, monthly: 0, eta: today };
  const since = iso(new Date(Date.parse(today) - 180 * 864e5));
  const recent = moves.filter((m) => m.on_date >= since).reduce((s, m) => s + Number(m.amount), 0);
  const monthly = recent > 0 ? recent / 6 : 0;
  if (monthly <= 0) return { left, monthly: 0, eta: null as string | null };
  const months = Math.ceil(left / monthly);
  const d = new Date(Date.parse(today));
  d.setMonth(d.getMonth() + months);
  return { left, monthly: mil(monthly), eta: iso(d) };
}

/** What's needed per month to make a target date. */
export function neededMonthly(left: number, targetOn: string | null, today: string): number | null {
  if (!targetOn || left <= 0) return null;
  const a = new Date(Date.parse(today)),
    b = new Date(Date.parse(targetOn));
  const months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  return months > 0 ? mil(left / months) : left;
}

/** In, out and net per month, oldest first, in TND; done entries only, transfers left out. */
export function monthlySeries(
  entries: Entry[],
  months: string[],
): { month: string; inn: number; out: number; net: number }[] {
  const t: Record<string, { inn: number; out: number }> = Object.fromEntries(
    months.map((m) => [m, { inn: 0, out: 0 }]),
  );
  for (const e of entries) {
    if (e.status !== "done" || e.kind === "transfer" || !e.done_on) continue;
    const m = e.done_on.slice(0, 7);
    if (!t[m]) continue;
    if (e.kind === "in") t[m].inn += toTnd(e);
    else t[m].out += toTnd(e);
  }
  return months.map((m) => ({ month: m, inn: mil(t[m].inn), out: mil(t[m].out), net: mil(t[m].inn - t[m].out) }));
}

/** The last n month keys ("2026-12"), oldest first. */
export function lastMonths(n: number, d = new Date()): string[] {
  return Array.from({ length: n }, (_, i) => {
    const x = new Date(d.getFullYear(), d.getMonth() - (n - 1 - i), 1);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`;
  });
}

/** The next date after `from` for a recurring bill. Month-ends stay sensible (31 Jan → 28 Feb). */
export function nextDate(from: string, every: "week" | "month" | "year"): string {
  const [y, m, dd] = from.split("-").map(Number);
  if (every === "week") return iso(new Date(y, m - 1, dd + 7));
  const months = every === "month" ? 1 : 12;
  const last = new Date(y, m - 1 + months + 1, 0).getDate();
  return iso(new Date(y, m - 1 + months, Math.min(dd, last)));
}

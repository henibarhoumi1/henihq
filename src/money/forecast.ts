// Where your money is heading: today's balance, plus everything planned and every recurring bill or
// income, day by day. And the checks a careful advisor would run on a freelancer's money.
import type { Recurring } from "@/lib/api";
import { iso, mil, nextDate, rateOf, toTnd, type Entry } from "@/lib/money";

export interface Point {
  day: string;
  balance: number;
  inn: number;
  out: number;
  items: { title: string; amount: number; kind: "in" | "out"; planned: boolean }[];
}

const addDays = (d: string, n: number) => {
  const [y, m, x] = d.split("-").map(Number);
  return iso(new Date(y, m - 1, x + n));
};

/**
 * One point a day from today for `days` days. Planned entries land on their due date (late ones today);
 * recurring ones are added from their next date on (the planned entries already cover the ones before).
 * Transfers move money between your own accounts, so they don't change the total.
 */
export function forecast(o: {
  start: number;
  today: string;
  planned: Entry[];
  recurring: Recurring[];
  fx: Record<string, number>;
  days: number;
}): Point[] {
  const end = addDays(o.today, o.days);
  const byDay = new Map<string, Point["items"]>();
  const put = (day: string, it: Point["items"][number]) => {
    const d = day < o.today ? o.today : day;
    if (d > end) return;
    byDay.set(d, [...(byDay.get(d) ?? []), it]);
  };
  for (const e of o.planned) {
    if (e.status !== "planned" || e.kind === "transfer") continue;
    put(e.due_on ?? o.today, { title: e.title, amount: toTnd(e), kind: e.kind, planned: true });
  }
  for (const r of o.recurring) {
    if (!r.active) continue;
    let d = r.next_on;
    let guard = 0;
    while (d <= end && guard++ < 400) {
      if (d >= o.today)
        put(d, {
          title: r.title,
          amount: mil(Number(r.amount) * rateOf(r.currency, o.fx)),
          kind: r.kind,
          planned: false,
        });
      d = nextDate(d, r.every);
    }
  }
  const out: Point[] = [];
  let bal = o.start;
  for (let i = 0; i <= o.days; i++) {
    const day = addDays(o.today, i);
    const items = byDay.get(day) ?? [];
    const inn = items.filter((x) => x.kind === "in").reduce((t, x) => t + x.amount, 0);
    const outV = items.filter((x) => x.kind === "out").reduce((t, x) => t + x.amount, 0);
    bal = mil(bal + inn - outV);
    out.push({ day, balance: bal, inn: mil(inn), out: mil(outV), items });
  }
  return out;
}

/** The lowest point, the end, and what's coming in and going out over the stretch. */
export function summary(points: Point[]) {
  if (!points.length) return null;
  const low = points.reduce((a, b) => (b.balance < a.balance ? b : a));
  const inn = mil(points.reduce((t, p) => t + p.inn, 0));
  const out = mil(points.reduce((t, p) => t + p.out, 0));
  return { low, end: points[points.length - 1], inn, out, net: mil(inn - out) };
}

export interface Check {
  id: string;
  level: "good" | "watch" | "act";
  title: string;
  detail: string;
  action?: { label: string; to: string };
}

/**
 * Plain checks on your money, for someone whose income comes in uneven chunks. Each one says what it
 * sees and what to do. Not financial advice: rules of thumb, worked out from your own numbers.
 */
export function checks(o: {
  liquid: number;
  savings: number;
  avgOut: number;
  avgIn: number;
  monthsOfData: number;
  rateThisMonth: number | null;
  rate3: number | null;
  low: Point | null;
  buffer: number;
  lateIn: { title: string; amount: number }[];
  subsMonthly: number;
  spikes: { name: string; now: number; avg: number }[];
  topShare: { name: string; share: number } | null;
  taxPct: number;
  incomeYtd: number;
  taxSaved: number;
  emergencyMonths: number;
}): Check[] {
  const out: Check[] = [];
  const f = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.round(n));
  if (o.monthsOfData < 2)
    out.push({
      id: "data",
      level: "watch",
      title: "A couple of months of entries make these checks sharp",
      detail: "Log what comes in and goes out for a few weeks; the averages below get real.",
    });
  if (o.low && o.low.balance < o.buffer)
    out.push({
      id: "crunch",
      level: "act",
      title: `Money gets tight around ${new Date(o.low.day + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`,
      detail: `Your total is heading down to ${f(o.low.balance)} TND, under your ${f(o.buffer)} TND cushion. Chase a payment, move a bill, or hold off on big spending until then.`,
      action: { label: "See the forecast", to: "/money/plan" },
    });
  if (o.lateIn.length) {
    const t = o.lateIn.reduce((s, x) => s + x.amount, 0);
    out.push({
      id: "late",
      level: "act",
      title: `${f(t)} TND owed to you is late`,
      detail: `${o.lateIn
        .slice(0, 3)
        .map((x) => x.title)
        .join(", ")}${o.lateIn.length > 3 ? "…" : ""}. A short, friendly reminder today usually works.`,
      action: { label: "Invoices", to: "/invoices" },
    });
  }
  if (o.avgOut > 0) {
    const months = (o.savings + Math.max(0, o.liquid - o.avgOut)) / o.avgOut;
    out.push(
      months >= o.emergencyMonths
        ? {
            id: "emergency",
            level: "good",
            title: `Emergency fund covers ${months.toFixed(1)} months`,
            detail: `At ${f(o.avgOut)} TND a month of spending. Your target is ${o.emergencyMonths}.`,
          }
        : {
            id: "emergency",
            level: months >= 2 ? "watch" : "act",
            title: `Emergency fund covers ${months.toFixed(1)} of ${o.emergencyMonths} months`,
            detail: `With uneven income, ${o.emergencyMonths} months of spending (${f(o.avgOut * o.emergencyMonths)} TND) set apart is what lets you say no to bad jobs. Put a fixed share of every payment there until it's full.`,
            action: { label: "Goals", to: "/money/goals" },
          },
    );
  }
  if (o.rate3 != null)
    out.push(
      o.rate3 >= 20
        ? {
            id: "rate",
            level: "good",
            title: `You keep ${o.rate3}% of what comes in`,
            detail: "Over the last three months. 20% or more is healthy.",
          }
        : {
            id: "rate",
            level: o.rate3 >= 0 ? "watch" : "act",
            title: o.rate3 >= 0 ? `You keep ${o.rate3}% of what comes in` : "You spent more than came in",
            detail:
              o.rate3 >= 0
                ? "Over the last three months. Aim for 20%: decide the savings amount the day a payment lands, before spending."
                : "Over the last three months spending beat income. Look at the biggest categories in Statistics.",
            action: { label: "Statistics", to: "/money/stats" },
          },
    );
  if (o.taxPct > 0 && o.incomeYtd > 0) {
    const need = (o.incomeYtd * o.taxPct) / 100;
    out.push(
      o.taxSaved >= need * 0.9
        ? {
            id: "tax",
            level: "good",
            title: "Tax money is set aside",
            detail: `${f(o.taxSaved)} of about ${f(need)} TND (${o.taxPct}% of this year's income).`,
          }
        : {
            id: "tax",
            level: "watch",
            title: `Set aside about ${f(need - o.taxSaved)} TND more for taxes`,
            detail: `${o.taxPct}% of the ${f(o.incomeYtd)} TND earned this year. A goal called "Taxes" counts; change the % in Money settings with your accountant.`,
            action: { label: "Goals", to: "/money/goals" },
          },
    );
  }
  for (const s of o.spikes.slice(0, 2))
    out.push({
      id: "spike-" + s.name,
      level: "watch",
      title: `${s.name} is high this month`,
      detail: `${f(s.now)} TND against about ${f(s.avg)} a month usually.`,
      action: { label: "Statistics", to: "/money/stats" },
    });
  if (o.avgOut > 0 && o.subsMonthly / o.avgOut > 0.12)
    out.push({
      id: "subs",
      level: "watch",
      title: `Subscriptions are ${Math.round((o.subsMonthly / o.avgOut) * 100)}% of your spending`,
      detail: `${f(o.subsMonthly)} TND a month. Set a "decide by" date on the ones you're not sure about.`,
      action: { label: "Subscriptions", to: "/money" },
    });
  if (o.topShare && o.topShare.share >= 60 && o.monthsOfData >= 3)
    out.push({
      id: "conc",
      level: "watch",
      title: `${o.topShare.share}% of your income comes from ${o.topShare.name}`,
      detail:
        "If that source slows down, so do you. One or two more steady clients or products would make income safer.",
    });
  const order = { act: 0, watch: 1, good: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

/** Can you afford it on that date? What it leaves against the cushion, and against the safety fund. */
export function afford(points: Point[], amount: number, day: string, buffer: number) {
  const after = points.filter((p) => p.day >= day);
  if (!after.length) return null;
  const low = after.reduce((a, b) => (b.balance < a.balance ? b : a));
  const left = low.balance - amount;
  return {
    at: after[0].balance - amount,
    low: left,
    lowDay: low.day,
    verdict: left >= buffer ? "yes" : left >= 0 ? "tight" : ("no" as "yes" | "tight" | "no"),
  };
}

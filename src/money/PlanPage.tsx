import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Field } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { toast } from "@/components/Toast";
import { useCategories, useContacts, useEntries, useRecurring, useSettings } from "@/lib/api";
import { fmt, fmtExact, HATS, iso, lastMonths, monthlySeries, rateOf, toTnd, type Entry } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import { EntrySheet } from "./EntrySheet";
import { afford, checks, forecast, summary, type Point } from "./forecast";
import { groupBy, perMonth, periodOf } from "./stats";
import { shortDate, useMoney } from "./useMoney";

const d = (day: string, o: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) =>
  new Date(day + "T00:00").toLocaleDateString("en-GB", o);

/** The money cockpit: where your balance is heading, what's coming and going, what to do about it. */
export function PlanPage() {
  const m = useMoney();
  const loc = useLocation();
  const rec = useRecurring().data ?? [];
  const settings = useSettings().data;
  const cats = useCategories().data ?? [];
  const contacts = useContacts().data ?? [];
  const [days, setDays] = useState(60);
  const [entry, setEntry] = useState<Entry | "in" | "out" | null>(null);
  const months6 = useMemo(() => lastMonths(6), []);
  const hist = useEntries(`${months6[0]}-01`, m.today).data ?? [];
  const year = useEntries(`${m.today.slice(0, 4)}-01-01`, m.today).data ?? [];
  const buffer = settings?.safe_buffer ?? 0;
  useEffect(() => {
    if (loc.hash)
      setTimeout(() => document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: "smooth" }), 200);
  }, [loc.hash]);

  const planned = useMemo(() => m.list.filter((e) => e.status === "planned"), [m.list]);
  const points = useMemo(
    () => forecast({ start: m.totalTnd, today: m.today, planned, recurring: rec, fx: m.fx, days: 180 }),
    [m.totalTnd, m.today, planned, rec, m.fx],
  );
  const shown = points.slice(0, days + 1);
  const sum = summary(shown);

  const advice = useMemo(() => {
    const series = monthlySeries(hist, months6)
      .slice(0, -1)
      .filter((s) => s.inn || s.out); // whole months only
    const avgOut = series.length ? series.reduce((t, s) => t + s.out, 0) / series.length : 0;
    const avgIn = series.length ? series.reduce((t, s) => t + s.inn, 0) / series.length : 0;
    const last3 = series.slice(-3);
    const in3 = last3.reduce((t, s) => t + s.inn, 0);
    const out3 = last3.reduce((t, s) => t + s.out, 0);
    const savings = m.accs.filter((a) => a.kind === "savings").reduce((t, a) => t + a.tnd, 0);
    const liquid = m.totalTnd - savings;
    const goalsSaved = (re: RegExp) =>
      (m.goals?.goals ?? [])
        .filter((g) => re.test(g.title))
        .reduce(
          (t, g) => t + (m.goals?.moves ?? []).filter((x) => x.goal_id === g.id).reduce((s, x) => s + x.amount, 0),
          0,
        );
    const cur = periodOf("month", new Date());
    const now = groupBy(hist, cur.from, cur.to, "out", (e) => e.category_id);
    const spikes = now
      .map((g) => {
        const before = series.length
          ? hist
              .filter(
                (e) =>
                  e.kind === "out" &&
                  e.status === "done" &&
                  e.category_id === g.key &&
                  e.done_on &&
                  e.done_on < cur.from,
              )
              .reduce((t, e) => t + toTnd(e), 0) / series.length
          : 0;
        return { name: cats.find((c) => c.id === g.key)?.name ?? "No category", now: g.total, avg: before };
      })
      .filter((s) => s.avg > 50 && s.now > s.avg * 1.5);
    const inc = groupBy(hist, `${months6[0]}-01`, m.today, "in", (e) => e.contact_id ?? e.hat);
    const total = inc.reduce((t, g) => t + g.total, 0);
    const srcName = (k: string | null) =>
      contacts.find((c) => c.id === k)?.company ||
      contacts.find((c) => c.id === k)?.name ||
      HATS.find((h) => h.id === k)?.name ||
      "one source";
    const top = inc[0] && total ? { name: srcName(inc[0].key), share: Math.round((inc[0].total / total) * 100) } : null;
    const incomeYtd = year.filter((e) => e.kind === "in" && e.status === "done").reduce((t, e) => t + toTnd(e), 0);
    const subsMonthly = rec
      .filter((r) => r.subscription)
      .reduce((t, r) => t + perMonth(r) * rateOf(r.currency, m.fx), 0);
    const lateIn = planned
      .filter((e) => e.kind === "in" && e.due_on && e.due_on < m.today)
      .map((e) => ({ title: e.title, amount: toTnd(e) }));
    const low = summary(points.slice(0, 61))?.low ?? null;
    return {
      avgOut,
      avgIn,
      savings,
      liquid,
      incomeYtd,
      months: series.length,
      list: checks({
        liquid,
        savings,
        avgOut,
        avgIn,
        monthsOfData: series.length,
        rateThisMonth: null,
        rate3: in3 > 0 ? Math.round(((in3 - out3) / in3) * 100) : null,
        low,
        buffer,
        lateIn,
        subsMonthly,
        spikes,
        topShare: top,
        taxPct: settings?.tax_pct ?? 20,
        incomeYtd,
        taxSaved: goalsSaved(/tax|imp[oô]t/i),
        emergencyMonths: settings?.emergency_months ?? 6,
      }),
      taxSaved: goalsSaved(/tax|imp[oô]t/i),
      emergencySaved: goalsSaved(/emergency|urgence|safety/i) + savings,
    };
  }, [hist, months6, m, cats, contacts, year, rec, planned, points, buffer, settings]);

  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Money</div>
          <h1 className="big">Plan & forecast</h1>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={() => setEntry("in")}>
            <Icon name="arrowDown" size={16} />
            Money to receive
          </button>
          <button type="button" className="btn dark" onClick={() => setEntry("out")}>
            <Icon name="arrowUp" size={16} />
            Bill to pay
          </button>
        </div>
      </div>

      <section className="panel">
        <div className="pill-head">
          <h2>Where your money is heading</h2>
          <div className="seg" role="group" aria-label="How far">
            {[30, 60, 90, 180].map((n) => (
              <button key={n} type="button" className={days === n ? "on" : ""} onClick={() => setDays(n)}>
                {n} days
              </button>
            ))}
          </div>
        </div>
        <ForecastChart points={shown} buffer={buffer} />
        {sum && (
          <div className="stats">
            <div>
              <span className="label">In {days} days</span>
              <span className="stat">{fmt(sum.end.balance)}</span>
              <span className="small">
                {sum.net >= 0 ? "+" : "−"}
                {fmt(Math.abs(sum.net))} from today's {fmt(m.totalTnd)}
              </span>
            </div>
            <div>
              <span className="label">Coming in</span>
              <span className="stat" style={{ color: "var(--mint)" }}>
                +{fmt(sum.inn)}
              </span>
              <span className="small">planned and recurring</span>
            </div>
            <div>
              <span className="label">Going out</span>
              <span className="stat">−{fmt(sum.out)}</span>
              <span className="small">bills, subscriptions, planned</span>
            </div>
            <div>
              <span className="label">Lowest point</span>
              <span className="stat" style={{ color: sum.low.balance < buffer ? "var(--danger)" : undefined }}>
                {fmt(sum.low.balance)}
              </span>
              <span className="small">
                on {d(sum.low.day, { weekday: "short", day: "numeric", month: "short" })}
                {sum.low.balance < buffer ? " · under your cushion" : ""}
              </span>
            </div>
          </div>
        )}
        <BalanceOn points={points} />
        <p className="small" style={{ margin: 0 }}>
          Only counts what you've planned and what repeats. Income you haven't added as "to receive" isn't in here, so
          the line is on the careful side.
        </p>
      </section>

      <div className="m-pair">
        <Upcoming
          title="To receive"
          kind="in"
          list={planned}
          today={m.today}
          onOpen={setEntry}
          onAdd={() => setEntry("in")}
        />
        <Upcoming
          title="To pay"
          kind="out"
          list={planned}
          today={m.today}
          onOpen={setEntry}
          onAdd={() => setEntry("out")}
        />
      </div>

      <section className="panel">
        <div className="pill-head">
          <h2>Your money, checked</h2>
          <span className="small">
            {advice.months ? `from your last ${advice.months} full month${advice.months === 1 ? "" : "s"}` : ""}
          </span>
        </div>
        {advice.list.map((c) => (
          <div key={c.id} className={"check-row " + c.level}>
            <span className="dot" aria-hidden="true" />
            <div style={{ flex: 1, minWidth: 0 }}>
              <b>{c.title}</b>
              <p className="small" style={{ margin: "2px 0 0" }}>
                {c.detail}
              </p>
            </div>
            {c.action && (
              <Link to={c.action.to} className="btn small">
                {c.action.label}
              </Link>
            )}
          </div>
        ))}
        <p className="small" style={{ margin: 0 }}>
          Rules of thumb from your own numbers, not financial advice. For taxes and big decisions, check with an
          accountant.
        </p>
      </section>

      <Ladder
        avgOut={advice.avgOut}
        liquid={advice.liquid}
        emergency={advice.emergencySaved}
        taxSaved={advice.taxSaved}
        incomeYtd={advice.incomeYtd}
        taxPct={settings?.tax_pct ?? 20}
        months={settings?.emergency_months ?? 6}
      />

      <Afford points={points} buffer={buffer} />

      {entry && (
        <EntrySheet
          entry={typeof entry === "string" ? null : entry}
          kind={typeof entry === "string" ? entry : undefined}
          planned={typeof entry === "string"}
          onClose={() => setEntry(null)}
        />
      )}
    </>
  );
}

/** The balance line, the cushion, today. Hover or drag across it to read any day. */
function ForecastChart({ points, buffer }: { points: Point[]; buffer: number }) {
  const W = 1000,
    H = 260,
    P = 8;
  const [at, setAt] = useState<number | null>(null);
  const box = useRef<SVGSVGElement>(null);
  if (points.length < 2) return null;
  const vals = points.map((p) => p.balance);
  const vmin = Math.min(...vals, buffer),
    vmax = Math.max(...vals, buffer);
  const span = Math.max(vmax - vmin, Math.abs(vmax) * 0.08, 100);
  const lo = vmin < 0 ? vmin - span * 0.1 : Math.max(0, vmin - span * 0.35),
    hi = vmax + span * 0.15;
  const x = (i: number) => P + (i / (points.length - 1)) * (W - P * 2);
  const y = (v: number) => H - P - ((v - lo) / (hi - lo || 1)) * (H - P * 2 - 24);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.balance).toFixed(1)}`).join("");
  const area = `${line}L${x(points.length - 1)},${H}L${x(0)},${H}Z`;
  const sel = at != null ? points[at] : null;
  const pick = (cx: number) => {
    const r = box.current!.getBoundingClientRect();
    const i = Math.round(((cx - r.left) / r.width) * (points.length - 1));
    setAt(Math.max(0, Math.min(points.length - 1, i)));
  };
  const lowI = vals.indexOf(Math.min(...vals));
  return (
    <div style={{ position: "relative" }}>
      <svg
        ref={box}
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        preserveAspectRatio="none"
        style={{ display: "block", height: 240, touchAction: "pan-y" }}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setAt(null)}
        role="img"
        aria-label={`Balance from ${fmt(vals[0])} to ${fmt(vals[vals.length - 1])} TND`}
      >
        <defs>
          <linearGradient id="fc" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#cbbef6" stopOpacity="0.35" />
            <stop offset="1" stopColor="#cbbef6" stopOpacity="0" />
          </linearGradient>
        </defs>
        {buffer > 0 && (
          <>
            <line
              x1={0}
              x2={W}
              y1={y(buffer)}
              y2={y(buffer)}
              stroke="#ffb0a8"
              strokeOpacity="0.6"
              strokeDasharray="6 6"
              vectorEffect="non-scaling-stroke"
            />
            <text
              x={W - 6}
              y={y(buffer) - 6}
              textAnchor="end"
              fill="#ffb0a8"
              fontSize="12"
              style={{ fontFamily: "var(--sans)" }}
            >
              cushion
            </text>
          </>
        )}
        {lo < 0 && (
          <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="rgba(255,255,255,0.25)" vectorEffect="non-scaling-stroke" />
        )}
        <path d={area} fill="url(#fc)" />
        <path
          d={line}
          fill="none"
          stroke="#cbbef6"
          strokeWidth="2.2"
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
        />
        {points.map((p, i) =>
          p.inn || p.out ? (
            <circle
              key={p.day}
              cx={x(i)}
              cy={y(p.balance)}
              r={p.inn > p.out ? 3.5 : 2.5}
              fill={p.inn > p.out ? "#b9f2cf" : "#fff"}
            />
          ) : null,
        )}
        <circle
          cx={x(lowI)}
          cy={y(vals[lowI])}
          r="5"
          fill="none"
          stroke="#ffb0a8"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        {sel && (
          <line
            x1={x(at!)}
            x2={x(at!)}
            y1={0}
            y2={H}
            stroke="rgba(255,255,255,0.4)"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      <div className="fc-tip" style={{ left: `${sel ? (at! / (points.length - 1)) * 100 : 0}%`, opacity: sel ? 1 : 0 }}>
        {sel && (
          <>
            <b className="num">{fmt(sel.balance)} TND</b>
            <span className="small">{d(sel.day, { weekday: "short", day: "numeric", month: "short" })}</span>
            {sel.items.slice(0, 4).map((it, i) => (
              <span key={i} className="small" style={{ display: "block" }}>
                {it.kind === "in" ? "+" : "−"}
                {fmt(it.amount)} {it.title}
              </span>
            ))}
          </>
        )}
      </div>
      <span className="small num" style={{ position: "absolute", left: 4, top: 6, pointerEvents: "none" }}>
        {fmt(hi)}
      </span>
      <span className="small num" style={{ position: "absolute", left: 4, top: 214, pointerEvents: "none" }}>
        {fmt(lo)}
      </span>
      <div style={{ display: "flex", justifyContent: "space-between" }} className="small">
        <span>Today</span>
        <span>{d(points[Math.floor(points.length / 2)].day)}</span>
        <span>{d(points[points.length - 1].day)}</span>
      </div>
    </div>
  );
}

function BalanceOn({ points }: { points: Point[] }) {
  const [day, setDay] = useState(points[30]?.day ?? points[points.length - 1].day);
  const p =
    points.find((x) => x.day === day) ?? (day > points[points.length - 1].day ? points[points.length - 1] : points[0]);
  const between = points
    .filter((x) => x.day > points[0].day && x.day <= day)
    .flatMap((x) => x.items.map((it) => ({ ...it, day: x.day })));
  return (
    <div className="balance-on">
      <label className="field" style={{ minWidth: 170 }}>
        <span>Your balance on</span>
        <input
          className="input"
          type="date"
          value={day}
          min={points[0].day}
          max={points[points.length - 1].day}
          onChange={(e) => e.target.value && setDay(e.target.value)}
        />
      </label>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <span className="num" style={{ fontSize: 30, fontWeight: 700, letterSpacing: "-0.03em" }}>
          {fmt(p.balance)} TND
        </span>
        <span className="small">
          {between.length} payment{between.length === 1 ? "" : "s"} in between · +
          {fmt(between.filter((x) => x.kind === "in").reduce((t, x) => t + x.amount, 0))} · −
          {fmt(between.filter((x) => x.kind === "out").reduce((t, x) => t + x.amount, 0))}
        </span>
      </div>
      <div className="chips">
        {[7, 14, 30, 60, 90].map(
          (n) =>
            points[n] && (
              <button
                key={n}
                type="button"
                className={"chip" + (day === points[n].day ? " on" : "")}
                onClick={() => setDay(points[n].day)}
              >
                +{n}d
              </button>
            ),
        )}
      </div>
    </div>
  );
}

function Upcoming({
  title,
  kind,
  list,
  today,
  onOpen,
  onAdd,
}: {
  title: string;
  kind: "in" | "out";
  list: Entry[];
  today: string;
  onOpen: (e: Entry) => void;
  onAdd: () => void;
}) {
  const qc = useQueryClient();
  const rows = list.filter((e) => e.kind === kind).sort((a, b) => ((a.due_on ?? "") < (b.due_on ?? "") ? -1 : 1));
  const in30 = rows
    .filter((e) => (e.due_on ?? today) <= iso(new Date(Date.now() + 30 * 864e5)))
    .reduce((t, e) => t + toTnd(e), 0);
  async function done(e: Entry) {
    must(await supabase.from("entries").update({ status: "done", done_on: today }).eq("id", e.id));
    qc.invalidateQueries();
    toast(kind === "in" ? "Marked received" : "Marked paid", "ok", async () => {
      must(await supabase.from("entries").update({ status: "planned", done_on: null }).eq("id", e.id));
      qc.invalidateQueries();
    });
  }
  return (
    <section className="panel">
      <div className="pill-head">
        <h2>{title}</h2>
        <span className="num" style={{ fontWeight: 700, color: kind === "in" ? "var(--mint)" : undefined }}>
          {kind === "in" ? "+" : "−"}
          {fmt(in30)} <span className="small">in 30 days</span>
        </span>
      </div>
      {rows.length === 0 && (
        <p className="small" style={{ margin: 0 }}>
          {kind === "in"
            ? "Nothing expected. Add payments clients owe you, and HQ counts them in the forecast."
            : "No bills planned. Add them, or set them to repeat in Money."}
        </p>
      )}
      {rows.slice(0, 12).map((e) => {
        const late = e.due_on && e.due_on < today;
        return (
          <div key={e.id} className="row">
            <button
              type="button"
              className="r-main"
              onClick={() => onOpen(e)}
              style={{ border: 0, background: "none", padding: 0, textAlign: "left" }}
            >
              <div className="r-title" style={{ fontSize: 14 }}>
                {e.title}
              </div>
              <div className="r-sub" style={{ color: late ? "var(--danger)" : undefined }}>
                {late ? `Late · was due ${shortDate(e.due_on)}` : `Due ${shortDate(e.due_on)}`}
                {e.recurring_id ? " · repeats" : ""}
                {e.invoice_id ? " · invoice" : ""}
              </div>
            </button>
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span className="num" style={{ fontWeight: 700 }}>
                {fmtExact(e.amount, e.currency).replace(/\.000$/, "")} <span className="small">{e.currency}</span>
              </span>
              <button
                type="button"
                className="icon-btn sm"
                onClick={() => done(e)}
                aria-label={kind === "in" ? `Received ${e.title}` : `Paid ${e.title}`}
              >
                <Icon name="check" size={15} />
              </button>
            </span>
          </div>
        );
      })}
      {rows.length > 12 && (
        <Link to="/money/entries" className="small">
          All {rows.length}
        </Link>
      )}
      <button type="button" className="btn small" style={{ alignSelf: "flex-start" }} onClick={onAdd}>
        <Icon name="plus" size={14} />
        {kind === "in" ? "Money to receive" : "Bill to pay"}
      </button>
    </section>
  );
}

/** The order that works for uneven income: a cushion, taxes, a safety fund, a steady pay, then goals. */
function Ladder({
  avgOut,
  liquid,
  emergency,
  taxSaved,
  incomeYtd,
  taxPct,
  months,
}: {
  avgOut: number;
  liquid: number;
  emergency: number;
  taxSaved: number;
  incomeYtd: number;
  taxPct: number;
  months: number;
}) {
  const steps = [
    {
      name: "A month of spending in your main account",
      have: liquid,
      need: avgOut,
      why: "So a late client doesn't mean a late rent.",
    },
    {
      name: `Taxes put aside (${taxPct}% of income)`,
      have: taxSaved,
      need: (incomeYtd * taxPct) / 100,
      why: 'Money that was never yours. Move it the day you\'re paid; a goal called "Taxes" tracks it.',
    },
    {
      name: `${months} months of spending kept safe`,
      have: emergency,
      need: avgOut * months,
      why: 'In a savings account or a goal with "Emergency" in its name. This is what buys you calm.',
    },
    {
      name: "Pay yourself the same amount each month",
      have: avgOut > 0 ? 1 : 0,
      need: 1,
      why:
        avgOut > 0
          ? `About ${fmt(Math.ceil(avgOut / 50) * 50)} TND, your usual spending. Good months top up the funds above; slow months draw on them.`
          : "Once there's a month or two of data, HQ suggests the amount.",
    },
    {
      name: "Then: goals, gear that pays, investing",
      have: 0,
      need: 0,
      why: "What's left after the four above goes to what moves your life and work forward.",
    },
  ];
  const firstOpen = steps.findIndex((s) => s.need > 0 && s.have < s.need);
  return (
    <section className="panel">
      <div className="pill-head">
        <h2>Your money plan</h2>
        <span className="small">for income that comes in uneven chunks</span>
      </div>
      <ol className="ladder">
        {steps.map((s, i) => {
          const pct =
            s.need > 0 ? Math.min(100, Math.round((s.have / s.need) * 100)) : i === steps.length - 1 ? 0 : 100;
          const state = s.need > 0 && pct >= 100 ? "done" : i === firstOpen ? "now" : "later";
          return (
            <li key={i} className={state}>
              <span className="num-badge">{state === "done" ? <Icon name="check" size={14} /> : i + 1}</span>
              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <b>{s.name}</b>
                  {s.need > 1 && (
                    <span className="num small">
                      {fmt(s.have)} / {fmt(s.need)}
                    </span>
                  )}
                </div>
                {s.need > 1 && (
                  <div className="bar">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                )}
                <span className="small">
                  {state === "now" ? "Do this now. " : ""}
                  {s.why}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Afford({ points, buffer }: { points: Point[]; buffer: number }) {
  const [amt, setAmt] = useState("");
  const [day, setDay] = useState(points[0].day);
  const [what, setWhat] = useState("");
  const r = Number(amt.replace(",", ".")) > 0 ? afford(points, Number(amt.replace(",", ".")), day, buffer) : null;
  return (
    <section className="panel" id="afford">
      <div className="pill-head">
        <h2>Can I afford it?</h2>
      </div>
      <div className="grid3">
        <Field label="What">
          <input className="input" value={what} onChange={(e) => setWhat(e.target.value)} placeholder="New lens" />
        </Field>
        <Field label="Costs (TND)">
          <input className="input num" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} />
        </Field>
        <Field label="When">
          <input
            className="input"
            type="date"
            value={day}
            min={points[0].day}
            max={points[points.length - 1].day}
            onChange={(e) => e.target.value && setDay(e.target.value)}
          />
        </Field>
      </div>
      {r && (
        <div className={"verdict " + r.verdict}>
          <b style={{ fontSize: 20 }}>
            {r.verdict === "yes" ? "Yes." : r.verdict === "tight" ? "You can, but it's tight." : "Not yet."}
          </b>
          <span>
            {r.verdict === "yes"
              ? `After ${what || "it"}, your lowest point is ${fmt(r.low)} TND on ${d(r.lowDay)}, still above your ${fmt(buffer)} TND cushion.`
              : r.verdict === "tight"
                ? `Your lowest point drops to ${fmt(r.low)} TND on ${d(r.lowDay)}, under the ${fmt(buffer)} TND cushion. Wait for the next payment, or buy it after ${d(r.lowDay)}.`
                : `It would take you to ${fmt(r.low)} TND on ${d(r.lowDay)}. Put it on the Wishlist and save for it.`}
          </span>
        </div>
      )}
    </section>
  );
}

/** On the overview: the next 30 days in one card. */
export function ForecastMini() {
  const m = useMoney();
  const rec = useRecurring().data ?? [];
  const buffer = useSettings().data?.safe_buffer ?? 0;
  const planned = useMemo(() => m.list.filter((e) => e.status === "planned"), [m.list]);
  const points = useMemo(
    () => forecast({ start: m.totalTnd, today: m.today, planned, recurring: rec, fx: m.fx, days: 30 }),
    [m.totalTnd, m.today, planned, rec, m.fx],
  );
  const s = summary(points);
  if (!s) return null;
  return (
    <section className="panel">
      <div className="pill-head">
        <h2>Next 30 days</h2>
        <Link to="/money/plan" className="btn small">
          Plan & forecast
          <Icon name="chevron" size={14} />
        </Link>
      </div>
      <ForecastChart points={points} buffer={buffer} />
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
        <span>
          <span className="small">On {d(s.end.day)} </span>
          <b className="num">{fmt(s.end.balance)} TND</b>
        </span>
        <span className="num" style={{ color: "var(--mint)" }}>
          +{fmt(s.inn)}
        </span>
        <span className="num">−{fmt(s.out)}</span>
        <span className="small" style={{ color: s.low.balance < buffer ? "var(--danger)" : undefined }}>
          lowest {fmt(s.low.balance)} on {d(s.low.day)}
        </span>
      </div>
    </section>
  );
}

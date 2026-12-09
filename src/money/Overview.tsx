import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useCategories, useEntries, useRecurring, type Recurring } from "@/lib/api";
import { fmt, fmtExact, HATS, iso, lastMonths, monthlySeries, sym, type Account, type Entry } from "@/lib/money";
import { RecurringSheet } from "./Dashboard";
import { Thumb } from "@/components/Thumb";
import { change, daysUntil, groupBy, perMonth, periodOf, totals } from "./stats";
import { shortDate, useMoney } from "./useMoney";

// Soft pastels that read on near-black, with near-black text on top of them.
export const PASTELS = [
  "#cbbef6",
  "#b9f2cf",
  "#ffd8b0",
  "#b5dcff",
  "#ffc2d4",
  "#fff1a8",
  "#d9ccff",
  "#c6f5ea",
  "#f3d1ff",
  "#e3e8ff",
];
const CARD_BG = [
  "linear-gradient(135deg, #f4f0ff 0%, #cbbef6 100%)",
  "linear-gradient(135deg, #effff5 0%, #b9f2cf 100%)",
  "linear-gradient(135deg, #fff6ec 0%, #ffd8b0 100%)",
  "linear-gradient(135deg, #f0f8ff 0%, #b5dcff 100%)",
  "linear-gradient(135deg, #fff1f5 0%, #ffc2d4 100%)",
];
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
export const pastelFor = (s: string) => PASTELS[hash(s) % PASTELS.length];
const initials = (s: string) =>
  s
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "·";

function Split({ n, unit = "TND" }: { n: number; unit?: string }) {
  const [a, b] = fmtExact(n, unit).split(".");
  return (
    <>
      {a}
      <small>
        {b ? `.${b}` : ""} {unit === "TND" ? "TND" : sym(unit)}
      </small>
    </>
  );
}

/** Change chip: green when it goes the way you want, soft red when it doesn't. */
function Delta({ pct, goodWhenUp = true }: { pct: number | null; goodWhenUp?: boolean }) {
  if (pct == null) return <span className="tag">New</span>;
  const good = pct === 0 || pct > 0 === goodWhenUp;
  return (
    <span className={"tag " + (good ? "up" : "down")}>
      {pct > 0 ? "+" : ""}
      {pct}%
    </span>
  );
}

export function MoneyTop({
  onAdd,
  onTransfer,
}: {
  onAdd: (k: Entry["kind"]) => void;
  onTransfer: (from?: string) => void;
}) {
  const m = useMoney();
  const now = new Date();
  const prev = periodOf("month", now, -1);
  const last = useEntries(prev.from, prev.to).data ?? [];
  const before = totals(last, prev.from, prev.to);
  // Compare with the same stretch of last month, so the 9th is weighed against the 9th.
  const day = now.getDate();
  const prevSame = totals(
    last,
    prev.from,
    iso(
      new Date(
        now.getFullYear(),
        now.getMonth() - 1,
        Math.min(day, new Date(now.getFullYear(), now.getMonth(), 0).getDate()),
      ),
    ),
  );
  const kept = m.month.inn - m.month.out;
  return (
    <div className="m-hero-row">
      <section className="hero" aria-label="Total balance">
        <span className="label">
          Total balance · {m.accs.length} account{m.accs.length === 1 ? "" : "s"}
        </span>
        <div className="big-num">
          <Split n={m.totalTnd} />
        </div>
        <span className="small" style={{ fontWeight: 600 }}>
          {kept >= 0 ? "+" : "−"}
          {fmt(Math.abs(kept))} TND kept this month · safe to spend {fmt(m.safe.amount)}
          {m.safe.until ? ` until ${shortDate(m.safe.until)}` : ""}
        </span>
        <div className="acts">
          <button type="button" className="btn dark" onClick={() => onTransfer()}>
            Transfer
          </button>
          <button type="button" className="btn" onClick={() => onAdd("in")}>
            Money in
          </button>
          <button type="button" className="btn" onClick={() => onAdd("out")}>
            Money out
          </button>
        </div>
      </section>
      <div className="m-flows">
        <div className="flow">
          <span className="label">Income this month</span>
          <span className="v">
            +{fmt(m.month.inn)}
            <span className="small" style={{ fontWeight: 600 }}>
              {" "}
              TND
            </span>
          </span>
          <div className="foot">
            <span className="small">
              {m.month.expectedIn ? `+${fmt(m.month.expectedIn)} expected` : `Last month ${fmt(before.inn)}`}
            </span>
            <Delta pct={change(m.month.inn, prevSame.inn)} />
          </div>
        </div>
        <div className="flow">
          <span className="label">Spending this month</span>
          <span className="v">
            −{fmt(m.month.out)}
            <span className="small" style={{ fontWeight: 600 }}>
              {" "}
              TND
            </span>
          </span>
          <div className="foot">
            <span className="small">
              {m.month.billsLeft ? `${fmt(m.month.billsLeft)} in bills to come` : `Last month ${fmt(before.out)}`}
            </span>
            <Delta pct={change(m.month.out, prevSame.out)} goodWhenUp={false} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Accounts as a stack of cards. Tap one to bring it forward; the front one has its actions. */
export function Wallet({
  onAccount,
  onTransfer,
  onAdd,
}: {
  onAccount: (a: Account | "new") => void;
  onTransfer: (from?: string) => void;
  onAdd: (k: Entry["kind"], account?: string) => void;
}) {
  const m = useMoney();
  const [front, setFront] = useState<string | null>(null);
  const accs = m.accs;
  const f = accs.find((a) => a.id === front) ?? accs[0];
  const order = f ? [...accs.filter((a) => a.id !== f.id), f] : [];
  return (
    <section className="panel">
      <div className="pill-head">
        <h2>
          My accounts<sup>{accs.length}</sup>
        </h2>
        <button type="button" className="btn small" onClick={() => onAccount("new")}>
          Add +
        </button>
      </div>
      {accs.length === 0 ? (
        <p className="empty">Add your bank, cash and wallets to see everything in one place.</p>
      ) : (
        <div className="wallet">
          {order.map((a) => {
            const i = accs.indexOf(a);
            const isFront = a.id === f.id;
            return (
              <div
                key={a.id}
                className={"wcard" + (isFront ? "" : " peek")}
                style={{ background: CARD_BG[i % CARD_BG.length], cursor: isFront ? "default" : "pointer" }}
                onClick={isFront ? undefined : () => setFront(a.id)}
                role={isFront ? undefined : "button"}
                tabIndex={isFront ? undefined : 0}
                aria-label={isFront ? undefined : `Show ${a.name}`}
                onKeyDown={(e) => {
                  if (!isFront && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    setFront(a.id);
                  }
                }}
              >
                <div className="wrow">
                  <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    {a.icon && (
                      <img src={a.icon} alt="" width={22} height={22} style={{ borderRadius: 6, objectFit: "cover" }} />
                    )}
                    {a.name}
                  </span>
                  <span style={{ textTransform: "capitalize" }}>{a.detail || a.kind}</span>
                </div>
                {isFront && (
                  <>
                    <div className="wnum" style={{ marginTop: 16 }}>
                      {fmtExact(a.balance, a.currency)}{" "}
                      <span style={{ fontSize: 14 }}>{a.currency === "TND" ? "TND" : sym(a.currency)}</span>
                    </div>
                    <div className="wrow">
                      <span>
                        {a.currency !== "TND"
                          ? `≈ ${fmt(a.tnd)} TND`
                          : `${Math.round((a.tnd / (m.totalTnd || 1)) * 100)}% of your money`}
                      </span>
                    </div>
                    <div className="acts">
                      <button type="button" className="btn" onClick={() => onTransfer(a.id)}>
                        Transfer
                      </button>
                      <button type="button" className="btn" onClick={() => onAdd("in", a.id)}>
                        In
                      </button>
                      <button type="button" className="btn" onClick={() => onAdd("out", a.id)}>
                        Out
                      </button>
                      <button type="button" className="btn" onClick={() => onAccount(a)}>
                        Edit
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Subscriptions: what they cost a month, when each one renews, and which to decide on soon. */
export function Subscriptions() {
  const rec = useRecurring().data ?? [];
  const m = useMoney();
  const [open, setOpen] = useState<Recurring | "sub" | "bill" | null>(null);
  const subs = rec.filter((r) => r.subscription && r.kind === "out");
  const bills = rec.filter((r) => !r.subscription);
  const monthly = subs.reduce(
    (t, r) => t + perMonth(r) * (r.currency === "TND" ? 1 : Number(m.fx[r.currency] ?? 1)),
    0,
  );
  const [showBills, setShowBills] = useState(false);
  return (
    <section className="panel">
      <div className="pill-head">
        <h2>
          Subscriptions<sup>{subs.length}</sup>
        </h2>
        <button type="button" className="btn small" onClick={() => setOpen("sub")}>
          Add +
        </button>
      </div>
      {subs.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div className="avatars">
            {subs.slice(0, 6).map((s) => (
              <span
                key={s.id}
                className="avatar"
                style={{ background: s.icon ? `center / cover url(${s.icon})` : pastelFor(s.title) }}
                title={s.title}
              >
                {s.icon ? "" : initials(s.title)[0]}
              </span>
            ))}
          </div>
          <div style={{ textAlign: "right" }}>
            <div className="num" style={{ fontWeight: 700, fontSize: 18 }}>
              {fmt(monthly)} TND
            </div>
            <div className="small">a month · {fmt(monthly * 12)} a year</div>
          </div>
        </div>
      )}
      {subs.length === 0 && (
        <p className="small" style={{ margin: 0 }}>
          Netflix, iCloud, Adobe, ChatGPT: add each once to see the monthly total and get a heads-up before they renew.
        </p>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {subs.map((s) => {
          const d = daysUntil(s.next_on, m.today);
          const decide = s.cancel_by ? daysUntil(s.cancel_by, m.today) : null;
          return (
            <button key={s.id} type="button" className="subrow" onClick={() => setOpen(s)}>
              {s.icon ? (
                <Thumb name={s.title} icon={s.icon} size={38} />
              ) : (
                <span className="sq" style={{ background: pastelFor(s.title) }}>
                  {initials(s.title)}
                </span>
              )}
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontWeight: 600, fontSize: 14 }}>{s.title}</span>
                <span className="small" style={{ display: "block", color: d <= 3 ? "var(--lilac)" : undefined }}>
                  {d === 0 ? "Renews today" : d === 1 ? "Renews tomorrow" : `Next ${shortDate(s.next_on)}`}
                </span>
                {decide != null && decide <= 14 && (
                  <span className="tag down" style={{ display: "inline-block", marginTop: 4 }}>
                    {decide < 0 ? "Decide: overdue" : `Decide in ${decide}d`}
                  </span>
                )}
              </span>
              <span className="price">
                {fmtExact(Number(s.amount), s.currency).replace(/\.000$/, "")}
                <small>
                  {" "}
                  {s.currency === "TND" ? "TND" : sym(s.currency)}/
                  {s.every === "year" ? "yr" : s.every === "week" ? "wk" : "mo"}
                </small>
              </span>
            </button>
          );
        })}
      </div>
      {bills.length > 0 && (
        <>
          <button
            type="button"
            className="btn small"
            style={{ alignSelf: "flex-start" }}
            onClick={() => setShowBills(!showBills)}
            aria-expanded={showBills}
          >
            {showBills ? "Hide" : "Show"} other bills on repeat · {bills.length}
          </button>
          {showBills &&
            bills.map((r) => (
              <button key={r.id} type="button" className="row click" onClick={() => setOpen(r)}>
                <div className="r-main">
                  <div className="r-title" style={{ fontSize: 14 }}>
                    {r.title}
                  </div>
                  <div className="r-sub">
                    Every {r.every} · next {shortDate(r.next_on)}
                  </div>
                </div>
                <span className="num" style={{ fontWeight: 700 }}>
                  {r.kind === "in" ? "+" : "−"}
                  {fmtExact(Number(r.amount), r.currency)}
                </span>
              </button>
            ))}
        </>
      )}
      <button type="button" className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => setOpen("bill")}>
        Add a bill on repeat
      </button>
      {open && (
        <RecurringSheet r={typeof open === "string" ? null : open} sub={open === "sub"} onClose={() => setOpen(null)} />
      )}
    </section>
  );
}

/** Income, spending or what you kept, month by month, as big soft bars. Tap one for its numbers. */
export function RevenueFlow() {
  const [n, setN] = useState<6 | 12>(6);
  const [what, setWhat] = useState<"inn" | "out" | "net">("inn");
  const months = lastMonths(12);
  const list = useEntries(`${months[0]}-01`, iso(new Date())).data ?? [];
  const series = monthlySeries(list, months).slice(-n);
  const vals = series.map((s) => s[what]);
  const max = Math.max(1, ...vals.map(Math.abs));
  const [sel, setSel] = useState<number | null>(null);
  const at = sel ?? series.length - 1;
  const prevV = at > 0 ? vals[at - 1] : 0;
  const pct = change(vals[at], prevV);
  return (
    <section className="panel">
      <div className="pill-head">
        <h2>{what === "inn" ? "Income" : what === "out" ? "Spending" : "Kept"} flow</h2>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <div className="seg" role="group" aria-label="Show">
            {(
              [
                ["inn", "In"],
                ["out", "Out"],
                ["net", "Kept"],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                type="button"
                className={what === k ? "on" : ""}
                onClick={() => setWhat(k)}
                aria-pressed={what === k}
              >
                {l}
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="Months">
            {([6, 12] as const).map((k) => (
              <button
                key={k}
                type="button"
                className={n === k ? "on" : ""}
                onClick={() => {
                  setN(k);
                  setSel(null);
                }}
                aria-pressed={n === k}
              >
                {k}m
              </button>
            ))}
          </div>
        </div>
      </div>
      <div
        style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}
      >
        <span className="num" style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.03em" }}>
          {vals[at] < 0 ? "−" : ""}
          {fmt(Math.abs(vals[at] ?? 0))} TND
        </span>
        <span className="small">
          {new Date(series[at].month + "-01").toLocaleDateString("en-GB", { month: "long", year: "numeric" })}{" "}
          {pct != null && (
            <span className={"tag " + (pct >= 0 === (what !== "out") ? "up" : "down")}>
              {pct > 0 ? "+" : ""}
              {pct}% vs month before
            </span>
          )}
        </span>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${series.length}, minmax(0,1fr))`,
          gap: n === 6 ? 10 : 6,
          alignItems: "end",
          height: 200,
        }}
        role="img"
        aria-label={`${what === "inn" ? "Income" : what === "out" ? "Spending" : "Kept"} for the last ${n} months`}
      >
        {series.map((s, i) => {
          const v = vals[i];
          const h = Math.max(6, (Math.abs(v) / max) * 100);
          const on = i === at;
          return (
            <button
              key={s.month}
              type="button"
              onClick={() => setSel(i)}
              aria-label={`${s.month}: ${fmt(v)} TND`}
              aria-pressed={on}
              style={{
                height: `${h}%`,
                border: 0,
                padding: 0,
                borderRadius: n === 6 ? 16 : 10,
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "center",
                paddingBottom: 8,
                background: on
                  ? "linear-gradient(180deg, #e3dbff, #a996f7)"
                  : v < 0
                    ? "rgba(255,176,168,0.22)"
                    : "rgba(255,255,255,0.10)",
                color: on ? "#0b0a10" : "#fff",
                fontSize: 11,
                fontWeight: 700,
                transition: "height .3s",
              }}
            >
              {n === 6 && h > 22 ? `${v < 0 ? "−" : ""}${(Math.abs(v) / 1000).toFixed(1)}k` : ""}
            </button>
          );
        })}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${series.length}, minmax(0,1fr))`,
          gap: n === 6 ? 10 : 6,
          marginTop: -6,
        }}
      >
        {series.map((s, i) => (
          <span key={s.month} className="small" style={{ textAlign: "center", fontWeight: i === at ? 700 : 500 }}>
            {new Date(s.month + "-01").toLocaleDateString("en-GB", { month: "short" })}
          </span>
        ))}
      </div>
    </section>
  );
}

/** Where this month's money went, by category, as a ring. */
export function SpendingSplit() {
  const [offset, setOffset] = useState(0);
  const p = periodOf("month", new Date(), offset);
  const list = useEntries(p.from, p.to).data ?? [];
  const cats = useCategories().data ?? [];
  const groups = groupBy(list, p.from, p.to, "out", (e) => e.category_id);
  const total = groups.reduce((t, g) => t + g.total, 0);
  const shown = groups.slice(0, 7);
  const rest = groups.slice(7).reduce((t, g) => t + g.total, 0);
  const parts = rest
    ? [...shown, { key: "__rest", total: rest, share: Math.round((rest / total) * 1000) / 10, count: 0 }]
    : shown;
  const name = (k: string | null) =>
    k === "__rest" ? "Everything else" : (cats.find((c) => c.id === k)?.name ?? "No category");
  const R = 70,
    C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <section className="panel">
      <div className="pill-head">
        <h2>Spending split</h2>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <button type="button" className="icon-btn" onClick={() => setOffset(offset - 1)} aria-label="Month before">
            ‹
          </button>
          <span className="chip" style={{ minWidth: 92, textAlign: "center" }}>
            {new Date(p.from + "T00:00").toLocaleDateString("en-GB", {
              month: "short",
              year: offset < -11 ? "numeric" : undefined,
            })}
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setOffset(Math.min(0, offset + 1))}
            disabled={offset >= 0}
            aria-label="Month after"
          >
            ›
          </button>
        </div>
      </div>
      {total === 0 ? (
        <p className="empty">Nothing spent{offset === 0 ? " yet this month" : " that month"}.</p>
      ) : (
        <div style={{ display: "flex", gap: 22, alignItems: "center", flexWrap: "wrap" }}>
          <svg
            viewBox="0 0 180 180"
            width="170"
            height="170"
            role="img"
            aria-label={`Spent ${fmt(total)} TND`}
            style={{ flexShrink: 0 }}
          >
            <circle cx="90" cy="90" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="20" />
            {parts.map((g, i) => {
              const len = (g.total / total) * C;
              const el = (
                <circle
                  key={String(g.key)}
                  cx="90"
                  cy="90"
                  r={R}
                  fill="none"
                  stroke={PASTELS[i % PASTELS.length]}
                  strokeWidth="20"
                  strokeDasharray={`${Math.max(0, len - 3)} ${C}`}
                  strokeDashoffset={-acc}
                  transform="rotate(-90 90 90)"
                  strokeLinecap="round"
                />
              );
              acc += len;
              return el;
            })}
            <text
              x="90"
              y="84"
              textAnchor="middle"
              fill="#d8cffd"
              fontSize="12"
              fontWeight="600"
              style={{ fontFamily: "var(--sans)" }}
            >
              Total
            </text>
            <text
              x="90"
              y="108"
              textAnchor="middle"
              fill="#fff"
              fontSize="22"
              fontWeight="700"
              style={{ fontFamily: "var(--sans)", letterSpacing: "-0.03em" }}
            >
              {fmt(total)}
            </text>
          </svg>
          <div
            style={{
              flex: "1 1 180px",
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0,1fr))",
              gap: "12px 16px",
            }}
          >
            {parts.map((g, i) => (
              <div key={String(g.key)} style={{ minWidth: 0 }}>
                <div className="small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {name(g.key)}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
                  <i style={{ width: 3, height: 14, borderRadius: 2, background: PASTELS[i % PASTELS.length] }} />
                  {Math.round(g.share)}%
                  <span className="small" style={{ fontWeight: 500 }}>
                    {fmt(g.total)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/** The latest money in, out and between accounts. */
export function RecentTransactions({ onOpen }: { onOpen: (e: Entry) => void }) {
  const m = useMoney();
  const cats = useCategories().data ?? [];
  const accName = (id: string | null) => m.accs.find((a) => a.id === id)?.name ?? "";
  const rows = useMemo(
    () =>
      m.list
        .filter((e) => e.status === "done")
        .sort((a, b) => ((b.done_on ?? "") > (a.done_on ?? "") ? 1 : (b.done_on ?? "") < (a.done_on ?? "") ? -1 : 0))
        .slice(0, 8),
    [m.list],
  );
  return (
    <section className="panel">
      <div className="pill-head">
        <h2>
          Recent transactions<sup>{m.list.filter((e) => e.status === "done").length}</sup>
        </h2>
        <Link to="/money/entries" className="small" style={{ fontWeight: 600 }}>
          See all ›
        </Link>
      </div>
      {rows.length === 0 && (
        <p className="empty">Nothing yet this month. Add what came in and went out, or snap a receipt.</p>
      )}
      <div>
        {rows.map((e) => (
          <button key={e.id} type="button" className="txn" onClick={() => onOpen(e)}>
            <span
              className="ic"
              style={
                e.kind === "in"
                  ? { background: "var(--mint-soft)", color: "var(--mint)" }
                  : e.kind === "transfer"
                    ? { background: "var(--lilac-soft)", color: "var(--lilac)" }
                    : undefined
              }
              aria-hidden="true"
            >
              {e.kind === "in" ? "↓" : e.kind === "out" ? "↑" : "⇄"}
            </span>
            <span style={{ minWidth: 0 }}>
              <span className="t-title" style={{ display: "block" }}>
                {e.title}
              </span>
              <span className="small">
                {e.kind === "transfer"
                  ? `${accName(e.account_id)} → ${accName(e.to_account_id)}`
                  : (cats.find((c) => c.id === e.category_id)?.name ?? HATS.find((h) => h.id === e.hat)?.name)}
              </span>
            </span>
            <span className="small hide-s">{shortDate(e.done_on)}</span>
            <span
              className="small hide-s"
              style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            >
              {e.kind === "transfer" ? "Transfer" : accName(e.account_id)}
            </span>
            <span className="amt" style={{ color: e.kind === "in" ? "var(--mint)" : undefined }}>
              {e.kind === "in" ? "+" : e.kind === "out" ? "−" : ""}
              {fmtExact(e.amount, e.currency)} <span className="small">{e.currency}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

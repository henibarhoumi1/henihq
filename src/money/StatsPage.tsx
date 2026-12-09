import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAccounts, useCategories, useEntries, useRecurring, useSettings } from "@/lib/api";
import { fmt, fmtExact, HATS, iso, lastMonths, monthlySeries, toTnd, type Entry } from "@/lib/money";
import { EntrySheet } from "./EntrySheet";
import { PASTELS } from "./Overview";
import { bestWorst, change, groupBy, perMonth, periodOf, totals, type Period } from "./stats";
import { shortDate } from "./useMoney";

const monthName = (m: string, long = false) =>
  new Date(m + "-01T00:00").toLocaleDateString("en-GB", {
    month: long ? "long" : "short",
    year: long ? "numeric" : undefined,
  });

function Delta({ pct, goodWhenUp = true }: { pct: number | null; goodWhenUp?: boolean }) {
  if (pct == null) return <span className="small">Nothing to compare</span>;
  const good = pct === 0 || pct > 0 === goodWhenUp;
  return (
    <span className={"tag " + (good ? "up" : "down")}>
      {pct > 0 ? "+" : ""}
      {pct}%
    </span>
  );
}

/** Month, quarter or year: totals against the period before, where it came from and went, the best and worst months. */
export function StatsPage() {
  const [kind, setKind] = useState<Period>("month");
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<Entry | null>(null);
  const now = new Date();
  const p = periodOf(kind, now, offset);
  const prev = periodOf(kind, now, offset - 1);
  const year = lastMonths(12);
  // One fetch covers this period, the one before and the last twelve months.
  const from = [prev.from, `${year[0]}-01`].sort()[0];
  const list = useEntries(from, p.to > iso(now) ? iso(now) : p.to).data ?? [];
  const cats = useCategories().data ?? [];
  const accounts = useAccounts().data ?? [];
  const rec = useRecurring().data ?? [];
  const fx = useSettings().data?.fx ?? {};
  const t = totals(list, p.from, p.to);
  const b = totals(list, prev.from, prev.to);
  const catName = (k: string | null) => cats.find((c) => c.id === k)?.name ?? "No category";

  const out = groupBy(list, p.from, p.to, "out", (e) => e.category_id);
  const outBefore = Object.fromEntries(
    groupBy(list, prev.from, prev.to, "out", (e) => e.category_id).map((g) => [String(g.key), g.total]),
  );
  const hats = groupBy(list, p.from, p.to, "in", (e) => e.hat);
  const byAcc = groupBy(list, p.from, p.to, "out", (e) => e.account_id);
  const bw = bestWorst(list, year);
  const subsMonthly = rec
    .filter((r) => r.subscription)
    .reduce((s, r) => s + perMonth(r) * (r.currency === "TND" ? 1 : Number(fx[r.currency] ?? 1)), 0);
  const monthsIn = kind === "month" ? 1 : kind === "quarter" ? 3 : 12;
  const biggest = useMemo(
    () =>
      list
        .filter((e) => e.kind === "out" && e.status === "done" && e.done_on && e.done_on >= p.from && e.done_on <= p.to)
        .sort((x, y) => toTnd(y) - toTnd(x))
        .slice(0, 6),
    [list, p.from, p.to],
  );

  // The chart: days of the month, or months of the quarter / year.
  const bars = useMemo(() => {
    if (kind !== "month")
      return monthlySeries(list, p.months).map((s) => ({
        key: s.month,
        label: monthName(s.month),
        inn: s.inn,
        out: s.out,
      }));
    const days = new Date(Number(p.from.slice(0, 4)), Number(p.from.slice(5, 7)), 0).getDate();
    const rows = Array.from({ length: days }, (_, i) => ({ key: String(i + 1), label: String(i + 1), inn: 0, out: 0 }));
    for (const e of list) {
      if (e.status !== "done" || e.kind === "transfer" || !e.done_on || e.done_on < p.from || e.done_on > p.to)
        continue;
      const r = rows[Number(e.done_on.slice(8, 10)) - 1];
      if (e.kind === "in") r.inn += toTnd(e);
      else r.out += toTnd(e);
    }
    return rows;
  }, [kind, list, p.from, p.to, p.months]);
  const max = Math.max(1, ...bars.flatMap((x) => [x.inn, x.out]));

  return (
    <>
      <div className="head">
        <div className="t">
          <Link to="/money" className="label">
            ‹ Money
          </Link>
          <h1 className="big">Statistics</h1>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <div className="seg" role="group" aria-label="Period">
            {(
              [
                ["month", "Month"],
                ["quarter", "Quarter"],
                ["year", "Year"],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                type="button"
                className={kind === k ? "on" : ""}
                aria-pressed={kind === k}
                onClick={() => {
                  setKind(k);
                  setOffset(0);
                }}
              >
                {l}
              </button>
            ))}
          </div>
          <button type="button" className="icon-btn" onClick={() => setOffset(offset - 1)} aria-label="Period before">
            ‹
          </button>
          <b style={{ minWidth: 130, textAlign: "center" }}>{p.label}</b>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setOffset(offset + 1)}
            disabled={offset >= 0}
            aria-label="Period after"
          >
            ›
          </button>
        </div>
      </div>

      <section className="stats">
        <div>
          <span className="label">Income</span>
          <span className="stat">+{fmt(t.inn)}</span>
          <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Delta pct={change(t.inn, b.inn)} />
            <span className="small">vs {prev.label}</span>
          </span>
        </div>
        <div>
          <span className="label">Spending</span>
          <span className="stat">−{fmt(t.out)}</span>
          <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Delta pct={change(t.out, b.out)} goodWhenUp={false} />
            <span className="small">vs {prev.label}</span>
          </span>
        </div>
        <div>
          <span className="label">Kept</span>
          <span className="stat" style={{ color: t.kept < 0 ? "var(--danger)" : "var(--mint)" }}>
            {t.kept < 0 ? "−" : "+"}
            {fmt(Math.abs(t.kept))}
          </span>
          <span className="small">
            {b.inn || b.out ? `${b.kept < 0 ? "−" : "+"}${fmt(Math.abs(b.kept))} in ${prev.label}` : "TND"}
          </span>
        </div>
        <div>
          <span className="label">Savings rate</span>
          <span className="stat">{t.rate == null ? "—" : `${t.rate}%`}</span>
          <span className="small">
            {t.rate == null
              ? "No income in this period"
              : t.rate >= 20
                ? "Healthy: 20% or more kept"
                : t.rate >= 0
                  ? "Under 20% of income kept"
                  : "Spent more than came in"}
          </span>
        </div>
      </section>

      <section className="panel">
        <div className="pill-head">
          <h2>{kind === "month" ? "Day by day" : "Month by month"}</h2>
          <span className="small" style={{ display: "flex", gap: 14 }}>
            <span>
              <i
                style={{
                  display: "inline-block",
                  width: 10,
                  height: 10,
                  borderRadius: 3,
                  background: "#b9f2cf",
                  marginRight: 6,
                }}
              />
              In
            </span>
            <span>
              <i
                style={{
                  display: "inline-block",
                  width: 10,
                  height: 10,
                  borderRadius: 3,
                  background: "#cbbef6",
                  marginRight: 6,
                }}
              />
              Out
            </span>
          </span>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${bars.length}, minmax(0,1fr))`,
            gap: kind === "month" ? 3 : 10,
            alignItems: "end",
            height: 200,
          }}
          role="img"
          aria-label={`Money in and out, ${p.label}`}
        >
          {bars.map((x) => (
            <div
              key={x.key}
              title={`${x.label}: in ${fmt(x.inn)} · out ${fmt(x.out)}`}
              style={{ display: "flex", gap: 2, alignItems: "end", height: "100%" }}
            >
              <div
                style={{
                  flex: 1,
                  height: `${(x.inn / max) * 100}%`,
                  minHeight: x.inn ? 3 : 0,
                  background: "#b9f2cf",
                  borderRadius: 6,
                }}
              />
              <div
                style={{
                  flex: 1,
                  height: `${(x.out / max) * 100}%`,
                  minHeight: x.out ? 3 : 0,
                  background: "#cbbef6",
                  borderRadius: 6,
                }}
              />
            </div>
          ))}
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${bars.length}, minmax(0,1fr))`,
            gap: kind === "month" ? 3 : 10,
          }}
        >
          {bars.map((x, i) => (
            <span key={x.key} className="small" style={{ textAlign: "center", fontSize: kind === "month" ? 10 : 12 }}>
              {kind !== "month" || i % 5 === 0 || i === bars.length - 1 ? x.label : ""}
            </span>
          ))}
        </div>
      </section>

      <div className="m-pair">
        <section className="panel">
          <div className="pill-head">
            <h2>Spending by category</h2>
            <span className="small">vs {prev.label}</span>
          </div>
          {out.length === 0 && <p className="empty">Nothing spent in {p.label}.</p>}
          {out.map((g, i) => {
            const before = outBefore[String(g.key)] ?? 0;
            const pct = change(g.total, before);
            return (
              <div key={String(g.key)} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 14 }}>
                  <b>{catName(g.key)}</b>
                  <span className="num" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    {fmt(g.total)} · {Math.round(g.share)}%
                    {pct != null && (
                      <span className={"tag " + (pct <= 0 ? "up" : "down")}>
                        {pct > 0 ? "+" : ""}
                        {Math.round(pct)}%
                      </span>
                    )}
                  </span>
                </div>
                <div className="bar" style={{ height: 8 }}>
                  <i style={{ width: `${g.share}%`, background: PASTELS[i % PASTELS.length] }} />
                </div>
              </div>
            );
          })}
        </section>

        <div className="m-col">
          <section className="panel">
            <div className="pill-head">
              <h2>Income by business</h2>
            </div>
            {hats.length === 0 && <p className="empty">No income in {p.label}.</p>}
            {hats.map((g, i) => (
              <div key={String(g.key)} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
                  <b>{HATS.find((h) => h.id === g.key)?.name}</b>
                  <span className="num">
                    {fmt(g.total)} · {Math.round(g.share)}% · {g.count} payment{g.count === 1 ? "" : "s"}
                  </span>
                </div>
                <div className="bar" style={{ height: 8 }}>
                  <i style={{ width: `${g.share}%`, background: PASTELS[(i + 1) % PASTELS.length] }} />
                </div>
              </div>
            ))}
          </section>
          <section className="panel">
            <div className="pill-head">
              <h2>Spent from</h2>
            </div>
            {byAcc.length === 0 && (
              <p className="small" style={{ margin: 0 }}>
                Nothing yet.
              </p>
            )}
            {byAcc.map((g) => (
              <div key={String(g.key)} style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
                <span>{accounts.find((a) => a.id === g.key)?.name ?? "No account"}</span>
                <span className="num" style={{ fontWeight: 700 }}>
                  {fmt(g.total)} · {Math.round(g.share)}%
                </span>
              </div>
            ))}
          </section>
        </div>
      </div>

      <div className="m-pair">
        <section className="panel">
          <div className="pill-head">
            <h2>Last twelve months</h2>
          </div>
          {!bw ? (
            <p className="empty">Not enough history yet.</p>
          ) : (
            <div className="grid2">
              <div className="card soft">
                <div className="label">Best month</div>
                <div className="stat" style={{ fontSize: 24 }}>
                  {monthName(bw.best.month, true)}
                </div>
                <div className="small">
                  Kept {bw.best.net < 0 ? "−" : "+"}
                  {fmt(Math.abs(bw.best.net))} TND
                </div>
              </div>
              <div className="card">
                <div className="label">Hardest month</div>
                <div className="stat" style={{ fontSize: 24 }}>
                  {monthName(bw.worst.month, true)}
                </div>
                <div className="small">
                  Kept {bw.worst.net < 0 ? "−" : "+"}
                  {fmt(Math.abs(bw.worst.net))} TND
                </div>
              </div>
              <div className="card">
                <div className="label">Average income</div>
                <div className="stat" style={{ fontSize: 24 }}>
                  {fmt(bw.avgIn)}
                </div>
                <div className="small">
                  a month, over {bw.months} month{bw.months === 1 ? "" : "s"} with activity
                </div>
              </div>
              <div className="card">
                <div className="label">Average spending</div>
                <div className="stat" style={{ fontSize: 24 }}>
                  {fmt(bw.avgOut)}
                </div>
                <div className="small">
                  a month · subscriptions are {fmt(subsMonthly)} of it
                  {bw.avgOut ? ` (${Math.round((subsMonthly / bw.avgOut) * 100)}%)` : ""}
                </div>
              </div>
            </div>
          )}
          {kind !== "month" && t.out > 0 && (
            <p className="small" style={{ margin: 0 }}>
              In {p.label} you spent about {fmt(t.out / monthsIn)} TND a month.
            </p>
          )}
        </section>

        <section className="panel">
          <div className="pill-head">
            <h2>Biggest expenses</h2>
            <span className="small">{p.label}</span>
          </div>
          {biggest.length === 0 && <p className="empty">Nothing spent.</p>}
          {biggest.map((e) => (
            <button key={e.id} type="button" className="row click" onClick={() => setOpen(e)}>
              <div className="r-main">
                <div className="r-title" style={{ fontSize: 14 }}>
                  {e.title}
                </div>
                <div className="r-sub">
                  {shortDate(e.done_on)} · {catName(e.category_id)}
                </div>
              </div>
              <span className="num" style={{ fontWeight: 700 }}>
                −{fmtExact(e.amount, e.currency)} <span className="small">{e.currency}</span>
              </span>
            </button>
          ))}
        </section>
      </div>
      {open && <EntrySheet entry={open} onClose={() => setOpen(null)} />}
    </>
  );
}

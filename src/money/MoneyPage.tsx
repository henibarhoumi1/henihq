import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useCategories, useSave, useYearEntries, type Scenario } from "@/lib/api";
import { fmt, fmtExact, goalPace, HATS, rebalance, sym, toTnd, type Account, type Bucket, type Entry } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import { AccountSheet } from "./AccountSheet";
import { BudgetVsActual, MonthChart, MoneySettings, RecurringList, Upcoming, useRecurringSync } from "./Dashboard";
import { EntrySheet } from "./EntrySheet";
import { shortDate, useMoney } from "./useMoney";

export function MoneyPage() {
  const m = useMoney();
  const [params, setParams] = useSearchParams();
  const [entry, setEntry] = useState<Entry | null | "new">(null);
  const [newKind, setNewKind] = useState<Entry["kind"]>("out");
  const [account, setAccount] = useState<Account | null | "new">(null);
  const [settings, setSettings] = useState(false);
  useRecurringSync();

  useEffect(() => {
    const add = params.get("add");
    if (add === "in" || add === "out") { setNewKind(add); setEntry("new"); setParams({}, { replace: true }); }
  }, [params, setParams]);

  const monthName = new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const recent = m.list.filter((e) => e.status === "done").slice(0, 8);

  return (
    <>
      <div className="head">
        <div className="t"><div className="label">{monthName}</div><h1 className="big">Money</h1></div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={() => setSettings(true)}>Settings</button>
          <button type="button" className="btn" onClick={() => { setNewKind("transfer"); setEntry("new"); }}>Move</button>
          <button type="button" className="btn" onClick={() => { setNewKind("in"); setEntry("new"); }}>Money in</button>
          <button type="button" className="btn dark" onClick={() => { setNewKind("out"); setEntry("new"); }}>Money out</button>
        </div>
      </div>
      {m.error && <p className="err">{String((m.error as Error).message)}</p>}

      <section className="stats">
        <div><span className="label">All accounts</span><span className="stat">{fmt(m.totalTnd)}</span><span className="small">TND, other currencies at today's rate</span></div>
        <div><span className="label">In this month</span><span className="stat">{fmt(m.month.inn)}</span><span className="small">{m.month.expectedIn ? `+${fmt(m.month.expectedIn)} expected` : "Nothing else expected"}</span></div>
        <div><span className="label">Out this month</span><span className="stat">{fmt(m.month.out)}</span><span className="small">{m.month.billsLeft ? `${fmt(m.month.billsLeft)} in bills to come` : "No bills left"}</span></div>
        <div><span className="label violet">Safe to spend</span><span className="stat" style={{ color: "var(--violet-ink)" }}>{fmt(m.safe.amount)}</span><span className="small">{m.safe.until ? `until ${shortDate(m.safe.until)}` : "for the next 30 days"}</span></div>
      </section>

      <section className="cards">
        {m.accs.map((a) => (
          <button type="button" key={a.id} className="card" onClick={() => setAccount(a)}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>{a.name}</div>
            <div className="small">{a.detail || a.kind}{a.currency !== "TND" ? ` · ≈ ${fmt(a.tnd)} TND` : ""}</div>
            <div className="num" style={{ fontSize: 20, fontWeight: 700, marginTop: 14 }}>{fmt(a.balance)} {a.currency !== "TND" ? sym(a.currency) : ""}</div>
          </button>
        ))}
        <button type="button" className="card" style={{ borderStyle: "dashed", display: "flex", alignItems: "center", justifyContent: "center", minHeight: 92, fontSize: 14 }} onClick={() => setAccount("new")}>Add an account</button>
      </section>

      <MonthChart />

      <section className="two">
        <Upcoming list={m.list} onOpen={(e) => setEntry(e)} />
        <BudgetVsActual list={m.list} from={m.from} />
      </section>

      <section style={{ display: "flex", flexWrap: "wrap", gap: 48 }}>
        <div style={{ flex: "3 1 460px", minWidth: 0 }}><Split income={m.month.inn} scenarios={m.scenarios ?? []} /></div>
        <div style={{ flex: "2 1 300px", minWidth: 0, display: "flex", flexDirection: "column", gap: 36 }}>
          <GoalsMini />
          <Hats />
        </div>
      </section>

      <section className="two">
        <div>
          <div className="sec-head"><h2 className="sec">Latest</h2><Link to="/money/entries" className="small">All entries</Link></div>
          {recent.length === 0 && <p className="empty">Nothing yet this month. Add what came in and went out, or snap a receipt.</p>}
          {recent.map((e) => <EntryRow key={e.id} e={e} onOpen={() => setEntry(e)} />)}
        </div>
        <RecurringList />
      </section>
      {settings && <MoneySettings onClose={() => setSettings(false)} />}

      {entry && <EntrySheet entry={entry === "new" ? null : entry} kind={newKind} onClose={() => setEntry(null)} />}
      {account && <AccountSheet account={account === "new" ? null : account} onClose={() => setAccount(null)} />}
    </>
  );
}

export function EntryRow({ e, onOpen }: { e: Entry; onOpen: () => void }) {
  const sign = e.kind === "in" ? "+" : e.kind === "out" ? "−" : "";
  return (
    <button type="button" className="row click" onClick={onOpen}>
      <div className="r-main">
        <div className="r-title">{e.title}</div>
        <div className="r-sub">{e.status === "planned" ? `Due ${shortDate(e.due_on)}` : shortDate(e.done_on)} · {HATS.find((h) => h.id === e.hat)?.name}{e.kind === "transfer" ? " · move" : ""}{e.receipts.length ? " · receipt" : ""}</div>
      </div>
      <div className="num" style={{ fontWeight: 700, whiteSpace: "nowrap", color: e.status === "planned" ? "var(--label)" : undefined }}>
        {sign}{fmtExact(e.amount, e.currency)} {e.currency}
      </div>
    </button>
  );
}

function Split({ income, scenarios }: { income: number; scenarios: Scenario[] }) {
  const qc = useQueryClient();
  const cats = useCategories().data ?? [];
  const saveScenario = useSave("split_scenarios");
  const [pick, setPick] = useState(0);
  const s = scenarios[pick];
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [base, setBase] = useState<number>(0);
  const [note, setNote] = useState("");
  useEffect(() => { if (s) { setBuckets(s.buckets); setBase(s.income > 0 ? s.income : income); } }, [s, income]);
  if (!s) return null;
  const amount = base;
  const fun = buckets.find((b) => b.name === "Going out");

  async function keep() { await saveScenario.mutateAsync({ id: s.id, buckets, income: base }); }
  async function setBudgets() {
    const month = new Date(); const first = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-01`;
    const rows = buckets.flatMap((b) => {
      const c = cats.find((x) => x.kind === "out" && x.name.toLowerCase() === b.name.toLowerCase());
      return c ? [{ month: first, category_id: c.id, amount: Math.round((amount * b.pct) / 100) }] : [];
    });
    must(await supabase.from("budgets").upsert(rows));
    await keep(); qc.invalidateQueries(); setNote(`${rows.length} budgets set for this month.`);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="sec-head">
        <h2 className="sec">Split this month</h2>
        <div className="chips">{scenarios.map((x, i) => <button type="button" key={x.id} className={"chip" + (i === pick ? " on" : "")} onClick={() => setPick(i)}>{x.name}</button>)}</div>
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, flexWrap: "wrap" }}>
        Splitting
        <input className="input num" style={{ width: 130, minHeight: 36 }} inputMode="decimal" value={base || ""} onChange={(e) => setBase(Number(e.target.value.replace(",", ".")) || 0)} onBlur={keep} aria-label="Income to split" />
        TND of income <span className="label" style={{ marginLeft: "auto" }}>Drag one · the rest adjust</span>
      </label>
      {buckets.map((b, i) => (
        <div key={b.name} className="split-row">
          <div style={{ fontSize: 14, fontWeight: 700 }}>
            {b.name}
            <button type="button" className="small" style={{ border: 0, background: "none", padding: "0 0 0 6px", color: "var(--label)" }}
              onClick={() => setBuckets(buckets.map((x, j) => (j === i ? { ...x, locked: !x.locked } : x)))} aria-pressed={!!b.locked}>
              {b.locked ? "· locked" : "· lock"}
            </button>
          </div>
          <input type="range" min={0} max={100} value={b.pct} disabled={b.locked} aria-label={`${b.name} share`}
            onChange={(e) => setBuckets(rebalance(buckets, i, Number(e.target.value)))} onPointerUp={keep} onKeyUp={keep} />
          <div className="num" style={{ fontFamily: "var(--mono)", fontSize: 13, textAlign: "right" }}>{b.pct}%</div>
          <div className="num" style={{ fontSize: 14, fontWeight: 700, textAlign: "right" }}>{fmt((amount * b.pct) / 100)}</div>
        </div>
      ))}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, paddingTop: 14, borderTop: "1px solid var(--hair)", fontSize: 14, flexWrap: "wrap" }}>
        <span>{fun ? <>Going out leaves you <b>{fmt((amount * fun.pct) / 100)} TND</b>, about {fmt((amount * fun.pct) / 100 / 4.3)} a week.</> : note}</span>
        <button type="button" className="btn small line" onClick={setBudgets}>Set as budgets</button>
      </div>
      {note && fun && <div className="small">{note}</div>}
    </div>
  );
}

function GoalsMini() {
  const m = useMoney();
  const goals = m.goals?.goals ?? [];
  const moves = m.goals?.moves ?? [];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="sec-head"><h2 className="sec">Goals</h2><Link to="/money/goals" className="small">All goals</Link></div>
      {goals.length === 0 && <p className="empty">No goals yet. <Link to="/money/goals">Set the first one</Link>, an emergency fund is a good start.</p>}
      {goals.slice(0, 4).map((g) => {
        const gm = moves.filter((x) => x.goal_id === g.id);
        const saved = gm.reduce((s, x) => s + x.amount, 0);
        const pace = goalPace(g.target, saved, gm, m.today);
        const pct = Math.min(100, Math.round((saved / g.target) * 100));
        return (
          <div key={g.id} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, gap: 8 }}><b>{g.title}</b><span className="num">{fmt(saved)} / {fmt(g.target)}</span></div>
            <div className="bar"><i style={{ width: `${pct}%` }} /></div>
            <div style={{ fontSize: 12 }}>{pace.eta ? `At this pace: ${new Date(pace.eta).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}` : "Add to it to see when you'll get there"}{g.auto_pct ? ` · ${g.auto_pct}% of each payment` : ""}</div>
          </div>
        );
      })}
    </div>
  );
}

function Hats() {
  const year = new Date().getFullYear();
  const list = useYearEntries(year).data ?? [];
  const rows = useMemo(() => {
    const t = Object.fromEntries(HATS.map((h) => [h.id, 0])) as Record<string, number>;
    for (const e of list) if (e.kind === "in" && e.status === "done" && e.done_on?.startsWith(String(year))) t[e.hat] += toTnd(e);
    const max = Math.max(1, ...Object.values(t));
    return HATS.map((h, i) => ({ ...h, v: t[h.id], w: (t[h.id] / max) * 100, c: ["#0a0a0a", "#7c63e6", "#cbbef6", "#e8e8e8"][i] }));
  }, [list, year]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="sec-head"><h2 className="sec">Income by hat · {year}</h2></div>
      {rows.map((r) => (
        <div key={r.id} style={{ display: "grid", gridTemplateColumns: "100px minmax(0,1fr) 76px", gap: 12, alignItems: "center", fontSize: 14 }}>
          <span>{r.name}</span><div style={{ height: 10, width: `${Math.max(r.w, 1)}%`, background: r.c }} /><span className="num" style={{ textAlign: "right" }}>{fmt(r.v)}</span>
        </div>
      ))}
    </div>
  );
}

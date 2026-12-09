import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { fmt, fmtExact } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import { shortDate, useMoney, weekday } from "@/money/useMoney";

function useClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t); }, []);
  return now;
}

export function Today() {
  const now = useClock();
  const m = useMoney();
  const invoices = useQuery({ queryKey: ["invoices-due"], queryFn: async () =>
    must(await supabase.from("invoices").select("id, number, client, total, currency, due_on, status").eq("kind", "invoice").in("status", ["sent"]).order("due_on")) as
      { id: string; number: string; client: { name?: string; company?: string }; total: number; currency: string; due_on: string | null }[] });

  const time = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
  const date = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Tunis" });
  const due = invoices.data ?? [];
  const late = due.filter((i) => i.due_on && i.due_on < m.today);
  const bills = m.planned.filter((e) => e.kind === "out").sort((a, b) => ((a.due_on ?? "") < (b.due_on ?? "") ? -1 : 1)).slice(0, 4);
  const things = [late.length ? `${late.length} late invoice${late.length > 1 ? "s" : ""}` : "", bills.length ? `${bills.length} bill${bills.length > 1 ? "s" : ""} coming` : ""].filter(Boolean);

  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Tunis · {time}</div>
          <h1 className="big">{date}</h1>
          <p className="lede">{things.length ? `Today: ${things.join(", ")}.` : "Nothing urgent. A good day to make something."}</p>
        </div>
      </div>

      <section className="stats stack" style={{ ["--cols" as string]: 3 }}>
        <div>
          <span className="label">Safe to spend</span>
          <span className="stat xl">{fmt(m.safe.amount)} <span style={{ fontSize: 20 }}>TND</span></span>
          <span className="small">{m.safe.until ? `Until ${m.safe.untilTitle} on ${shortDate(m.safe.until)}.` : "For the next 30 days."} Bills, savings and a cushion already set aside.</span>
        </div>
        <div>
          <span className="label">Training</span>
          <span style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em" }}>Your plan</span>
          <span className="small">Workouts arrive with the Training module.</span>
          <Link to="/training" className="btn dark" style={{ alignSelf: "flex-start", marginTop: 8 }}>Open training</Link>
        </div>
        <CheckIn />
      </section>

      <section className="two">
        <div>
          <div className="sec-head"><h2 className="sec">Money due to you</h2><Link to="/invoices" className="small">Invoices</Link></div>
          {due.length === 0 && <p className="empty">No invoices waiting.</p>}
          {due.slice(0, 4).map((i) => (
            <Link key={i.id} to={`/invoices/${i.id}`} className="row">
              <div className="r-main"><div className="r-title">{i.number} · {i.client.company || i.client.name}</div><div className="r-sub">{i.due_on ? (i.due_on < m.today ? `Late since ${shortDate(i.due_on)}` : `Due ${shortDate(i.due_on)}`) : "No due date"}</div></div>
              <div className="num" style={{ fontWeight: 700 }}>{fmtExact(Number(i.total), i.currency)} {i.currency}</div>
            </Link>
          ))}
        </div>
        <div>
          <div className="sec-head"><h2 className="sec">Bills coming</h2><Link to="/money/entries" className="small">Entries</Link></div>
          {bills.length === 0 && <p className="empty">Nothing planned to pay.</p>}
          {bills.map((e) => (
            <div key={e.id} className="row">
              <div style={{ display: "flex", gap: 16 }}><span className="label" style={{ width: 40, paddingTop: 3 }}>{e.due_on ? weekday(e.due_on) : ""}</span><div><div className="r-title">{e.title}</div><div className="r-sub">{shortDate(e.due_on)}</div></div></div>
              <div className="num" style={{ fontWeight: 700 }}>−{fmtExact(e.amount, e.currency)} {e.currency}</div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

/** Mood for today, kept on this device until the Mind module stores check-ins. */
function CheckIn() {
  const key = `hq.mood.${new Date().toISOString().slice(0, 10)}`;
  const [mood, setMood] = useState<number | null>(() => { try { return Number(localStorage.getItem(key)) || null; } catch { return null; } });
  const pick = (n: number) => { setMood(n); try { localStorage.setItem(key, String(n)); } catch { /* storage off */ } };
  return (
    <div>
      <span className="label">Check-in</span>
      <span style={{ fontSize: 18, fontWeight: 700 }}>How are you today?</span>
      <div style={{ display: "flex", gap: 8 }} role="group" aria-label="Mood">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-pressed={mood === n} aria-label={`Mood ${n} of 5`} onClick={() => pick(n)}
            style={{ width: 44, height: 44, flexShrink: 0, borderRadius: "50%", fontWeight: 700, border: `1px solid ${mood === n ? "var(--lilac)" : "var(--hair)"}`, background: mood === n ? "var(--lilac)" : "#fff" }}>{n}</button>
        ))}
      </div>
    </div>
  );
}

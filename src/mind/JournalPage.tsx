import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useSettings, useYearEntries } from "@/lib/api";
import { iso, toTnd } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import { useSessions } from "@/training/api";
import { useCheckins, useNotes } from "./api";
import { label, patterns, type Checkin, type Note } from "./model";
import { NoteSheet } from "./NoteSheet";

interface Habit { key: string; name: string; unit: string }

/** Save today's check-in; shared by Today and the Journal. */
export function useCheckinSave() {
  const qc = useQueryClient();
  return async (day: string, patch: Partial<Checkin>) => {
    must(await supabase.from("checkins").upsert({ day, ...patch }, { onConflict: "day" }));
    qc.invalidateQueries({ queryKey: ["checkins"] });
  };
}

function Scale({ label: l, value, onPick }: { label: string; value: number | null; onPick: (n: number) => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <span style={{ width: 80, fontSize: 14, fontWeight: 700 }}>{l}</span>
      <div style={{ display: "flex", gap: 6 }} role="group" aria-label={l}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-pressed={value === n} aria-label={`${l} ${n} of 5`} onClick={() => onPick(n)}
            style={{ width: 44, height: 44, flexShrink: 0, borderRadius: "50%", fontWeight: 700, border: `1px solid ${value === n ? "var(--lilac)" : "var(--hair)"}`, background: value === n ? "var(--lilac)" : "#fff" }}>{n}</button>
        ))}
      </div>
    </div>
  );
}

export function JournalPage() {
  const today = iso(new Date());
  const checkins = useCheckins(120).data ?? [];
  const notes = useNotes().data ?? [];
  const habits: Habit[] = useSettings().data?.habits ?? [];
  const sessions = useSessions(200).data ?? [];
  const entries = useYearEntries(new Date().getFullYear()).data ?? [];
  const save = useCheckinSave();
  const c = checkins.find((x) => x.day === today) ?? { day: today, mood: null, energy: null, anxiety: null, sleep: null, habits: {}, note: "" };
  const [note, setNote] = useState(c.note);
  useEffect(() => setNote(c.note), [c.note]);
  const [edit, setEdit] = useState<Note | null | "new">(null);
  const [newKind, setNewKind] = useState<Note["kind"]>("journal");

  const decisions = notes.filter((n) => n.kind === "decision" && n.status !== "reviewed");
  const toReview = decisions.filter((n) => n.review_on && n.review_on <= today);
  const goals = notes.filter((n) => n.kind === "goal" && n.status !== "dropped");
  const dreams = notes.filter((n) => n.kind === "dream").slice(0, 6);
  const journal = notes.filter((n) => n.kind === "journal").slice(0, 10);

  const found = useMemo(() => {
    const trained = new Set(sessions.map((s) => iso(new Date(s.started_at))));
    const spend: Record<string, number> = {};
    for (const e of entries) if (e.kind === "out" && e.status === "done" && e.done_on) spend[e.done_on] = (spend[e.done_on] ?? 0) + toTnd(e);
    return patterns(checkins, trained, spend, Object.fromEntries(habits.map((h) => [h.key, h.name])));
  }, [checkins, sessions, entries, habits]);

  const last14 = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 13 + i); return iso(d); });

  return (
    <>
      <div className="head">
        <div className="t"><div className="label">Mind</div><h1 className="big">Journal</h1></div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link to="/brain" className="btn">Brain</Link>
          <button type="button" className="btn" onClick={() => { setNewKind("decision"); setEdit("new"); }}>A decision</button>
          <button type="button" className="btn dark" onClick={() => { setNewKind("journal"); setEdit("new"); }}>Write</button>
        </div>
      </div>

      <section className="two">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="sec-head"><h2 className="sec">Today</h2><span className="label">{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</span></div>
          <Scale label="Mood" value={c.mood} onPick={(mood) => save(today, { mood })} />
          <Scale label="Energy" value={c.energy} onPick={(energy) => save(today, { energy })} />
          <Scale label="Anxiety" value={c.anxiety} onPick={(anxiety) => save(today, { anxiety })} />
          <label style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 80, fontSize: 14, fontWeight: 700 }}>Sleep</span>
            <input className="input num" inputMode="decimal" style={{ width: 90 }} defaultValue={c.sleep ?? ""} key={String(c.sleep)} onBlur={(e) => save(today, { sleep: e.target.value ? Number(e.target.value.replace(",", ".")) : null })} aria-label="Hours of sleep" />
            <span className="small">hours</span>
          </label>
          {habits.map((h) => {
            const v = c.habits?.[h.key] ?? 0;
            const setV = (n: number) => save(today, { habits: { ...c.habits, [h.key]: Math.max(0, n) } });
            return (
              <div key={h.key} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ width: 80, fontSize: 14, fontWeight: 700 }}>{h.name}</span>
                <button type="button" className="btn small" onClick={() => setV(v - 1)} aria-label={`Less ${h.name}`}>−</button>
                <span className="num" style={{ minWidth: 24, textAlign: "center", fontWeight: 700 }}>{v}</span>
                <button type="button" className="btn small" onClick={() => setV(v + 1)} aria-label={`More ${h.name}`}>+</button>
                <span className="small">{h.unit}</span>
              </div>
            );
          })}
          <textarea className="input" placeholder="A line about today (optional)" value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== c.note && save(today, { note })} aria-label="A line about today" />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="sec-head"><h2 className="sec">Two weeks</h2></div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(14, minmax(0,1fr))", gap: 4, alignItems: "end", height: 90 }} role="img" aria-label="Mood over the last two weeks">
            {last14.map((d) => { const m = checkins.find((x) => x.day === d)?.mood; return <div key={d} title={`${d}: ${m ?? "—"}`} style={{ height: m ? `${m * 18}px` : 3, background: m ? (m >= 4 ? "#7c63e6" : m >= 3 ? "#cbbef6" : "#0a0a0a") : "#e8e8e8", borderRadius: 3 }} />; })}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between" }} className="label"><span>{last14[0].slice(5)}</span><span>Mood</span><span>Today</span></div>
          <div className="card soft" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="label violet">Patterns</div>
            {found.length === 0 ? <p className="small" style={{ margin: 0 }}>Patterns appear after a few weeks of check-ins: sleep, training, habits and spending set against your mood.</p>
              : found.map((f) => <p key={f} style={{ margin: 0, fontSize: 15, lineHeight: 1.45 }}>{f}</p>)}
          </div>
        </div>
      </section>

      <section className="two">
        <div>
          <div className="sec-head"><h2 className="sec">Decisions</h2><span className="label">{toReview.length ? `${toReview.length} to look back on` : ""}</span></div>
          {decisions.length === 0 && <p className="empty">Write a decision down with what you expect, then come back and judge the call.</p>}
          {[...toReview, ...decisions.filter((d) => !toReview.includes(d))].map((n) => (
            <button key={n.id} type="button" className="row click" onClick={() => setEdit(n)}>
              <div className="r-main"><div className="r-title">{label(n)}</div><div className="r-sub">{n.review_on ? `Look back ${n.review_on}` : "No date to look back"}</div></div>
              {toReview.includes(n) && <span className="tag">LOOK BACK</span>}
            </button>
          ))}
        </div>
        <div>
          <div className="sec-head"><h2 className="sec">Goals and dreams</h2></div>
          {goals.length + dreams.length === 0 && <p className="empty">Big goals and the dreams you wake up with live here.</p>}
          {goals.map((n) => <button key={n.id} type="button" className="row click" onClick={() => setEdit(n)}><div className="r-title">{label(n)}</div><span className="label">{n.status === "done" ? "DONE" : "GOAL"}</span></button>)}
          {dreams.map((n) => <button key={n.id} type="button" className="row click" onClick={() => setEdit(n)}><div className="r-title">{label(n)}</div><span className="label violet">DREAM</span></button>)}
        </div>
      </section>

      <section>
        <div className="sec-head"><h2 className="sec">Pages</h2></div>
        {journal.length === 0 && <p className="empty">Nothing written yet.</p>}
        {journal.map((n) => (
          <button key={n.id} type="button" className="row click" onClick={() => setEdit(n)}>
            <div className="r-main"><div className="r-title">{label(n)}</div><div className="r-sub">{n.body.slice(0, 120)}</div></div>
            <span className="label">{new Date(n.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
          </button>
        ))}
      </section>
      {edit && <NoteSheet note={edit === "new" ? null : edit} kind={newKind} onClose={() => setEdit(null)} />}
    </>
  );
}

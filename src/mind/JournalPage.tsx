import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useSettings, useYearEntries } from "@/lib/api";
import { iso, toTnd } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import { useSessions } from "@/training/api";
import { useCheckins, useNotes } from "./api";
import { label, patterns, type Note } from "./model";
import { NoteSheet } from "./NoteSheet";
import { Confirm, Sheet } from "@/components/Sheet";
import { open as openSealed, seal } from "@/vault/crypto";
import { useVault, vaultKey } from "@/vault/session";

interface Habit {
  key: string;
  name: string;
  unit: string;
  sealed?: boolean;
}

/** Save today's check-in; shared by Today and the Journal. */
function Scale({ label: l, value, onPick }: { label: string; value: number | null; onPick: (n: number) => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <span style={{ width: 80, fontSize: 14, fontWeight: 700 }}>{l}</span>
      <div style={{ display: "flex", gap: 6 }} role="group" aria-label={l}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={value === n}
            aria-label={`${l} ${n} of 5`}
            onClick={() => onPick(n)}
            style={{
              width: 44,
              height: 44,
              flexShrink: 0,
              borderRadius: "50%",
              fontWeight: 700,
              border: `1px solid ${value === n ? "var(--lilac)" : "var(--hair)"}`,
              background: value === n ? "var(--lilac)" : "var(--surface-2)",
              color: value === n ? "var(--on-light)" : "var(--ink)",
            }}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}
export { useCheckinSave } from "./checkin";
import { useCheckinSave } from "./checkin";

export function JournalPage() {
  const today = iso(new Date());
  const checkins = useCheckins(120).data ?? [];
  const notes = useNotes().data ?? [];
  const habits: Habit[] = useSettings().data?.habits ?? [];
  const sessions = useSessions(200).data ?? [];
  const entries = useYearEntries(new Date().getFullYear()).data ?? [];
  const save = useCheckinSave();
  const c = checkins.find((x) => x.day === today) ?? {
    day: today,
    mood: null,
    energy: null,
    anxiety: null,
    sleep: null,
    habits: {},
    note: "",
  };
  const [note, setNote] = useState(c.note);
  useEffect(() => setNote(c.note), [c.note]);
  const [edit, setEdit] = useState<Note | null | "new">(null);
  const [habitsOpen, setHabitsOpen] = useState(false);
  // Sealed habits (S): counted inside an encrypted field, readable only while the Vault is open.
  const vault = useVault();
  const [opened, setOpened] = useState<Record<string, Record<string, number>>>({});
  useEffect(() => {
    const k = vaultKey();
    if (!k) {
      setOpened({});
      return;
    }
    let live = true;
    (async () => {
      const out: Record<string, Record<string, number>> = {};
      for (const x of checkins)
        if (x.sealed) {
          try {
            out[x.day] = JSON.parse(await openSealed(k, x.sealed, "checkin:" + x.day));
          } catch {
            /* other key */
          }
        }
      if (live) setOpened(out);
    })();
    return () => {
      live = false;
    };
  }, [checkins, vault.open]);
  async function setSealed(key: string, value: number) {
    const k = vaultKey();
    if (!k) return;
    const next = { ...(opened[today] ?? {}), [key]: Math.max(0, value) };
    setOpened({ ...opened, [today]: next });
    await save(today, { sealed: await seal(k, JSON.stringify(next), "checkin:" + today) });
  }
  const [newKind, setNewKind] = useState<Note["kind"]>("journal");

  const decisions = notes.filter((n) => n.kind === "decision" && n.status !== "reviewed");
  const toReview = decisions.filter((n) => n.review_on && n.review_on <= today);
  const goals = notes.filter((n) => n.kind === "goal" && n.status !== "dropped");
  const dreams = notes.filter((n) => n.kind === "dream").slice(0, 6);
  const journal = notes.filter((n) => n.kind === "journal").slice(0, 10);

  const found = useMemo(() => {
    const trained = new Set(sessions.map((s) => iso(new Date(s.started_at))));
    const spend: Record<string, number> = {};
    for (const e of entries)
      if (e.kind === "out" && e.status === "done" && e.done_on) spend[e.done_on] = (spend[e.done_on] ?? 0) + toTnd(e);
    const merged = checkins.map((x) => ({ ...x, habits: { ...x.habits, ...(opened[x.day] ?? {}) } }));
    const named = habits.filter((h) => !h.sealed || vault.open);
    return patterns(merged, trained, spend, Object.fromEntries(named.map((h) => [h.key, h.name])));
  }, [checkins, sessions, entries, habits, opened, vault.open]);

  const last14 = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 13 + i);
    return iso(d);
  });

  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Brain</div>
          <h1 className="big">Journal</h1>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={() => setHabitsOpen(true)}>
            Habits
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setNewKind("decision");
              setEdit("new");
            }}
          >
            A decision
          </button>
          <button
            type="button"
            className="btn dark"
            onClick={() => {
              setNewKind("journal");
              setEdit("new");
            }}
          >
            Write
          </button>
        </div>
      </div>

      <section className="two">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="sec-head">
            <h2 className="sec">Today</h2>
            <span className="label">
              {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
            </span>
          </div>
          <Scale label="Mood" value={c.mood} onPick={(mood) => save(today, { mood })} />
          <Scale label="Energy" value={c.energy} onPick={(energy) => save(today, { energy })} />
          <Scale label="Anxiety" value={c.anxiety} onPick={(anxiety) => save(today, { anxiety })} />
          <label style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 80, fontSize: 14, fontWeight: 700 }}>Sleep</span>
            <input
              className="input num"
              inputMode="decimal"
              style={{ width: 90 }}
              defaultValue={c.sleep ?? ""}
              key={String(c.sleep)}
              onBlur={(e) => save(today, { sleep: e.target.value ? Number(e.target.value.replace(",", ".")) : null })}
              aria-label="Hours of sleep"
            />
            <span className="small">hours</span>
          </label>
          {habits.map((h) => {
            if (h.sealed && !vault.open)
              return (
                <div key={h.key} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ width: 80, fontSize: 14, fontWeight: 700 }}>{h.name}</span>
                  <Link to="/vault" className="small" style={{ textDecoration: "underline" }}>
                    {vault.exists ? "Locked · open the Vault" : "Set up the Vault to count this privately"}
                  </Link>
                </div>
              );
            const v = h.sealed ? (opened[today]?.[h.key] ?? 0) : (c.habits?.[h.key] ?? 0);
            const setV = (n: number) =>
              h.sealed ? setSealed(h.key, n) : save(today, { habits: { ...c.habits, [h.key]: Math.max(0, n) } });
            return (
              <div key={h.key} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ width: 80, fontSize: 14, fontWeight: 700 }}>{h.name}</span>
                <button type="button" className="btn small" onClick={() => setV(v - 1)} aria-label={`Less ${h.name}`}>
                  −
                </button>
                <span className="num" style={{ minWidth: 24, textAlign: "center", fontWeight: 700 }}>
                  {v}
                </span>
                <button type="button" className="btn small" onClick={() => setV(v + 1)} aria-label={`More ${h.name}`}>
                  +
                </button>
                <span className="small">{h.unit}</span>
              </div>
            );
          })}
          <textarea
            className="input"
            placeholder="A line about today (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => note !== c.note && save(today, { note })}
            aria-label="A line about today"
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="sec-head">
            <h2 className="sec">Two weeks</h2>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(14, minmax(0,1fr))",
              gap: 4,
              alignItems: "end",
              height: 90,
            }}
            role="img"
            aria-label="Mood over the last two weeks"
          >
            {last14.map((d) => {
              const m = checkins.find((x) => x.day === d)?.mood;
              return (
                <div
                  key={d}
                  title={`${d}: ${m ?? "—"}`}
                  style={{
                    height: m ? `${m * 18}px` : 3,
                    background: m
                      ? m >= 4
                        ? "#a996f7"
                        : m >= 3
                          ? "var(--lilac)"
                          : "#ffffff"
                      : "rgba(255,255,255,0.12)",
                    borderRadius: 3,
                  }}
                />
              );
            })}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between" }} className="label">
            <span>{last14[0].slice(5)}</span>
            <span>Mood</span>
            <span>Today</span>
          </div>
          <div className="card soft" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="label violet">Patterns</div>
            {found.length === 0 ? (
              <p className="small" style={{ margin: 0 }}>
                Patterns appear after a few weeks of check-ins: sleep, training, habits and spending set against your
                mood.
              </p>
            ) : (
              found.map((f) => (
                <p key={f} style={{ margin: 0, fontSize: 16, lineHeight: 1.45 }}>
                  {f}
                </p>
              ))
            )}
          </div>
        </div>
      </section>

      <section className="two">
        <div>
          <div className="sec-head">
            <h2 className="sec">Decisions</h2>
            <span className="label">{toReview.length ? `${toReview.length} to look back on` : ""}</span>
          </div>
          {decisions.length === 0 && (
            <p className="empty">Write a decision down with what you expect, then come back and judge the call.</p>
          )}
          {[...toReview, ...decisions.filter((d) => !toReview.includes(d))].map((n) => (
            <button key={n.id} type="button" className="row click" onClick={() => setEdit(n)}>
              <div className="r-main">
                <div className="r-title">{label(n)}</div>
                <div className="r-sub">{n.review_on ? `Look back ${n.review_on}` : "No date to look back"}</div>
              </div>
              {toReview.includes(n) && <span className="tag">LOOK BACK</span>}
            </button>
          ))}
        </div>
        <div>
          <div className="sec-head">
            <h2 className="sec">Goals and dreams</h2>
          </div>
          {goals.length + dreams.length === 0 && (
            <p className="empty">Big goals and the dreams you wake up with live here.</p>
          )}
          {goals.map((n) => (
            <button key={n.id} type="button" className="row click" onClick={() => setEdit(n)}>
              <div className="r-title">{label(n)}</div>
              <span className="label">{n.status === "done" ? "DONE" : "GOAL"}</span>
            </button>
          ))}
          {dreams.map((n) => (
            <button key={n.id} type="button" className="row click" onClick={() => setEdit(n)}>
              <div className="r-title">{label(n)}</div>
              <span className="label violet">DREAM</span>
            </button>
          ))}
        </div>
      </section>

      <section>
        <div className="sec-head">
          <h2 className="sec">Pages</h2>
        </div>
        {journal.length === 0 && <p className="empty">Nothing written yet.</p>}
        {journal.map((n) => (
          <button key={n.id} type="button" className="row click" onClick={() => setEdit(n)}>
            <div className="r-main">
              <div className="r-title">{label(n)}</div>
              <div className="r-sub">{n.body.slice(0, 120)}</div>
            </div>
            <span className="label">
              {new Date(n.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
            </span>
          </button>
        ))}
      </section>
      {edit && <NoteSheet note={edit === "new" ? null : edit} kind={newKind} onClose={() => setEdit(null)} />}
      {habitsOpen && <HabitsSheet habits={habits} onClose={() => setHabitsOpen(false)} />}
    </>
  );
}

function HabitsSheet({ habits, onClose }: { habits: Habit[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [list, setList] = useState<Habit[]>(habits);
  const [name, setName] = useState("");
  async function save() {
    must(await supabase.from("settings").update({ habits: list }).eq("id", true));
    qc.invalidateQueries({ queryKey: ["settings"] });
    onClose();
  }
  return (
    <Sheet
      title="Habits"
      onClose={onClose}
      foot={
        <button type="button" className="btn dark" onClick={save}>
          Save
        </button>
      }
    >
      <p className="small">
        Counted each day in your check-in and set against your mood in Patterns. Sealed ones are encrypted with your
        Vault passphrase.
      </p>
      {list.map((h, i) => (
        <div
          key={h.key}
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0,1fr) 110px auto auto",
            gap: 8,
            alignItems: "center",
          }}
        >
          <input
            className="input"
            value={h.name}
            onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
            aria-label="Habit name"
          />
          <input
            className="input"
            value={h.unit}
            placeholder="unit"
            onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, unit: e.target.value } : x)))}
            aria-label="Unit"
          />
          <label className="small" style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input
              type="checkbox"
              checked={!!h.sealed}
              onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, sealed: e.target.checked } : x)))}
            />
            sealed
          </label>
          <Confirm className="btn small" onConfirm={() => setList(list.filter((_, j) => j !== i))}>
            ×
          </Confirm>
        </div>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) {
            setList([...list, { key: "h" + Date.now().toString(36), name: name.trim(), unit: "" }]);
            setName("");
          }
        }}
        style={{ display: "flex", gap: 8 }}
      >
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Coffee, cigarettes, reading…"
          aria-label="New habit"
        />
        <button className="btn">Add</button>
      </form>
      <p className="small">Changing a habit from open to sealed only seals the days counted from then on.</p>
    </Sheet>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Confirm, Sheet } from "@/components/Sheet";
import { useProfile } from "@/body/api";
import { liftingKcal } from "@/body/model";
import { enqueue, onPending, pending } from "@/lib/queue";
import { must, supabase } from "@/lib/supabase";
import { bestsBefore, useRecentSets, type Session } from "./api";
import { EquipIcon } from "./EquipIcon";
import { ExerciseBrowser } from "./LibraryPage";
import { imageUrl, title, useExercises } from "./library";
import { clock, minutesBetween, records, suggest, volume, type LoggedSet, type PlanItem } from "./model";

interface Local {
  session: Session;
  sets: LoggedSet[];
  at: number;
}
const key = (id: string) => `hq.session.${id}`;
function readLocal(id: string): Local | null {
  try {
    return JSON.parse(localStorage.getItem(key(id)) || "null");
  } catch {
    return null;
  }
}
function writeLocal(l: Local) {
  try {
    localStorage.setItem(key(l.session.id), JSON.stringify(l));
  } catch {
    /* storage off */
  }
}

/** The phone at the gym: one exercise at a time, big buttons, last time's numbers, a rest timer. */
export function SessionPage() {
  const { id } = useParams();
  const [st, setSt] = useState<Local | null>(() => (id ? readLocal(id) : null));
  const [err, setErr] = useState("");

  useEffect(() => {
    if (st || !id) return;
    (async () => {
      try {
        const session = must(await supabase.from("sessions").select("*").eq("id", id).single()) as Session;
        const sets = (
          must(await supabase.from("session_sets").select("*").eq("session_id", id).order("done_at")) as LoggedSet[]
        ).map((s) => ({ ...s, weight: Number(s.weight) }));
        setSt({ session: { ...session, plan: session.plan ?? [] }, sets, at: 0 });
      } catch (e) {
        setErr((e as Error).message);
      }
    })();
  }, [id, st]);

  if (err)
    return (
      <div className="auth">
        <div className="box">
          <h1>Session not found</h1>
          <p className="small">{err}</p>
          <Link className="btn" to="/training">
            Back
          </Link>
        </div>
      </div>
    );
  if (!st)
    return (
      <div className="auth">
        <p className="label">Opening…</p>
      </div>
    );
  return st.session.ended_at ? (
    <Summary st={st} />
  ) : (
    <Live
      st={st}
      setSt={(l) => {
        writeLocal(l);
        setSt(l);
      }}
    />
  );
}

function useWakeLock() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> };
    };
    const get = async () => {
      try {
        lock = (await nav.wakeLock?.request("screen")) ?? null;
      } catch {
        /* not allowed */
      }
    };
    const vis = () => {
      if (document.visibilityState === "visible") void get();
    };
    void get();
    document.addEventListener("visibilitychange", vis);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      void lock?.release();
    };
  }, []);
}

function useTick(ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

function Live({ st, setSt }: { st: Local; setSt: (l: Local) => void }) {
  useWakeLock();
  useTick();
  const nav = useNavigate();
  const qc = useQueryClient();
  const ex = useExercises().data;
  const history = useRecentSets().data ?? [];
  const [restUntil, setRestUntil] = useState<number | null>(null);
  const [restTotal, setRestTotal] = useState(90);
  const [editing, setEditing] = useState<LoggedSet | null>(null);
  const [list, setList] = useState(false);
  const [adding, setAdding] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [showPics, setShowPics] = useState(false);
  const [queued, setQueued] = useState(pending());
  useEffect(() => onPending(setQueued), []);

  const kg = useProfile().data?.weight_kg ?? null;
  const plan = st.session.plan;
  const item: PlanItem | undefined = plan[st.at];
  const done = st.sets.filter((s) => s.item_no === st.at);
  const e = item ? ex?.byId[item.ex] : undefined;

  // Last time: this exercise's sets from the most recent other session.
  const last = useMemo(() => {
    if (!item) return [];
    const other = history.filter((s) => s.ex === item.ex && s.session_id !== st.session.id);
    const sid = other[0]?.session_id;
    return other.filter((s) => s.session_id === sid).sort((a, b) => a.set_no - b.set_no);
  }, [history, item, st.session.id]);

  const setNo = done.length + 1;
  const proposed = suggest(item?.sets[setNo - 1] ?? item?.sets[item.sets.length - 1], last, setNo);
  const [weight, setWeight] = useState(proposed.weight);
  const [reps, setReps] = useState(proposed.reps);
  const keyNow = `${st.at}:${setNo}:${last.length}`;
  const seen = useRef("");
  useEffect(() => {
    if (seen.current !== keyNow) {
      seen.current = keyNow;
      setWeight(proposed.weight);
      setReps(proposed.reps);
    }
  }, [keyNow, proposed.weight, proposed.reps]);

  // Rest ends: buzz once.
  const left = restUntil ? Math.ceil((restUntil - Date.now()) / 1000) : 0;
  useEffect(() => {
    if (restUntil && left <= 0) {
      try {
        navigator.vibrate?.([200, 100, 200]);
      } catch {
        /* no vibration */
      }
      setRestUntil(null);
    }
  }, [left, restUntil]);

  const log = useCallback(() => {
    if (!item) return;
    const s: LoggedSet = {
      id: crypto.randomUUID(),
      session_id: st.session.id,
      ex: item.ex,
      item_no: st.at,
      set_no: setNo,
      weight,
      reps,
      kind: "work",
      done_at: new Date().toISOString(),
    };
    enqueue({ table: "session_sets", row: { ...s }, mode: "upsert" });
    const allDone = setNo >= item.sets.length;
    setSt({ ...st, sets: [...st.sets, s], at: allDone && st.at < plan.length - 1 ? st.at + 1 : st.at });
    setRestTotal(item.rest);
    setRestUntil(Date.now() + item.rest * 1000);
  }, [item, st, setNo, weight, reps, setSt, plan.length]);

  function saveEdit(s: LoggedSet | null, remove = false) {
    if (!editing) return;
    if (remove) {
      enqueue({ table: "session_sets", row: { id: editing.id }, mode: "delete" });
      setSt({ ...st, sets: st.sets.filter((x) => x.id !== editing.id) });
    } else if (s) {
      enqueue({ table: "session_sets", row: { ...s }, mode: "upsert" });
      setSt({ ...st, sets: st.sets.map((x) => (x.id === s.id ? s : x)) });
    }
    setEditing(null);
  }

  function addExercise(id: string) {
    const lastSets = history.filter((s) => s.ex === id).slice(0, 3);
    const nextPlan = [
      ...plan,
      {
        ex: id,
        rest: 90,
        sets: lastSets.length
          ? lastSets.map((s) => ({ reps: s.reps, weight: s.weight }))
          : [
              { reps: 10, weight: 0 },
              { reps: 10, weight: 0 },
              { reps: 10, weight: 0 },
            ],
      },
    ];
    const session = { ...st.session, plan: nextPlan };
    enqueue({ table: "sessions", row: { id: session.id, plan: nextPlan }, mode: "update" });
    setSt({ ...st, session, at: nextPlan.length - 1 });
    setAdding(false);
  }

  async function finish(feel: number | null, note: string) {
    const ended_at = new Date().toISOString();
    const kcal = kg
      ? liftingKcal(kg, minutesBetween(st.session.started_at, ended_at), feel && feel >= 4 ? "hard" : "moderate")
      : null;
    enqueue({ table: "sessions", row: { id: st.session.id, ended_at, feel, note, kcal }, mode: "update" });
    setSt({ ...st, session: { ...st.session, ended_at, feel, note, kcal } });
    qc.invalidateQueries();
  }

  const step = e?.equipment === "dumbbell" || e?.equipment === "kettlebell" ? 2 : weight < 10 ? 1 : 2.5;
  const big = { minHeight: 64, fontSize: 20 };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        maxWidth: 560,
        margin: "0 auto",
        padding: "16px 18px calc(24px + env(safe-area-inset-bottom))",
        gap: 18,
      }}
    >
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <button type="button" className="btn small" onClick={() => nav("/training")}>
          ← Training
        </button>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontWeight: 700 }}>{st.session.name}</div>
          <div className="label num">
            {minutesBetween(st.session.started_at, null)} MIN{queued ? ` · ${queued} TO SYNC` : ""}
          </div>
        </div>
        <button type="button" className="btn small dark" onClick={() => setFinishing(true)}>
          Finish
        </button>
      </header>

      <div style={{ display: "flex", gap: 4 }} aria-label={`Exercise ${st.at + 1} of ${plan.length}`}>
        {plan.map((p, i) => {
          const n = st.sets.filter((s) => s.item_no === i).length;
          return (
            <button
              key={i}
              type="button"
              aria-label={`Go to exercise ${i + 1}`}
              onClick={() => setSt({ ...st, at: i })}
              style={{
                flex: 1,
                height: 6,
                border: 0,
                padding: 0,
                borderRadius: 999,
                background:
                  i === st.at ? "var(--violet)" : n >= p.sets.length ? "#ffffff" : n ? "var(--lilac)" : "var(--surface-3)",
              }}
            />
          );
        })}
      </div>

      {!item ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 14, alignItems: "flex-start" }}>
          <h1 className="big" style={{ fontSize: "var(--t-title)" }}>
            Free session
          </h1>
          <p>Add the exercises as you go.</p>
          <button type="button" className="btn dark" style={big} onClick={() => setAdding(true)}>
            Add an exercise
          </button>
        </div>
      ) : (
        <>
          <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="label">
              {String(st.at + 1).padStart(2, "0")} / {String(plan.length).padStart(2, "0")}
            </div>
            <div style={{ display: "flex", gap: 12, alignItems: "flex-start", justifyContent: "space-between" }}>
              <h1 style={{ margin: 0, fontSize: 28, lineHeight: 1.1, letterSpacing: "-0.03em" }}>
                {e?.name ?? item.ex}
              </h1>
              {e && e.images.length > 0 && (
                <button
                  type="button"
                  className="btn small"
                  onClick={() => setShowPics(!showPics)}
                  aria-pressed={showPics}
                >
                  {showPics ? "Hide" : "How"}
                </button>
              )}
            </div>
            <div className="small" style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <EquipIcon name={e?.equipment ?? "other"} size={16} />
              {e ? e.muscles.map(title).join(", ") : ""} · rest {clock(item.rest)}
            </div>
            {showPics && e && (
              <div className="grid2">
                {e.images.map((p) => (
                  <img key={p} src={imageUrl(p)} alt="" style={{ width: "100%", borderRadius: 10 }} />
                ))}
              </div>
            )}
            <div
              className="small"
              style={{
                padding: "10px 12px",
                background: "var(--lilac-soft)",
                borderRadius: 10,
                color: "var(--label)",
              }}
            >
              {last.length ? (
                <>
                  Last time:{" "}
                  <b className="num">
                    {last
                      .filter((s) => s.kind === "work")
                      .map((s) => `${s.weight}×${s.reps}`)
                      .join(", ")}
                  </b>
                </>
              ) : (
                "First time logging this one."
              )}
            </div>
          </section>

          <section>
            {Array.from({ length: Math.max(item.sets.length, done.length + 1) }).map((_, k) => {
              const s = done[k];
              const target = item.sets[k];
              const current = !s && k === done.length;
              return (
                <div key={k} className="row" style={{ padding: "12px 0", opacity: !s && !current ? 0.5 : 1 }}>
                  <span className="label" style={{ width: 52 }}>
                    SET {k + 1}
                  </span>
                  {s ? (
                    <button
                      type="button"
                      onClick={() => setEditing(s)}
                      style={{
                        border: 0,
                        background: "none",
                        flex: 1,
                        textAlign: "left",
                        fontSize: 20,
                        fontWeight: 700,
                      }}
                      className="num"
                    >
                      {s.weight} kg × {s.reps} <span style={{ color: "var(--mint)" }}>✓</span>
                    </button>
                  ) : (
                    <span className="num" style={{ flex: 1, fontSize: 16 }}>
                      {current
                        ? "now"
                        : target
                          ? (() => {
                              const g = suggest(target, last, k + 1);
                              return `${g.weight} kg × ${g.reps}`;
                            })()
                          : "extra"}
                    </span>
                  )}
                </div>
              );
            })}
          </section>

          <section style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Stepper label="Weight · kg" value={weight} step={step} onChange={setWeight} decimals />
            <Stepper label="Reps" value={reps} step={1} onChange={(v) => setReps(Math.max(0, Math.round(v)))} />
          </section>
          <button type="button" className="btn dark" style={{ ...big, width: "100%" }} onClick={log}>
            Log set {setNo}
          </button>

          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <button
              type="button"
              className="btn"
              disabled={st.at === 0}
              onClick={() => setSt({ ...st, at: st.at - 1 })}
            >
              ← Previous
            </button>
            <button type="button" className="btn" onClick={() => setList(true)}>
              All
            </button>
            <button
              type="button"
              className="btn"
              disabled={st.at >= plan.length - 1}
              onClick={() => setSt({ ...st, at: st.at + 1 })}
            >
              Next →
            </button>
          </div>
        </>
      )}

      {restUntil && left > 0 && (
        <div
          role="timer"
          aria-live="polite"
          style={{
            position: "fixed",
            left: 0,
            right: 0,
            bottom: 0,
            background: "var(--glass)",
            backdropFilter: "blur(22px)",
            borderTop: "1px solid var(--line)",
            color: "#fff",
            padding: "18px 20px calc(18px + env(safe-area-inset-bottom))",
            display: "flex",
            flexDirection: "column",
            gap: 12,
            zIndex: 30,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div className="label" style={{ color: "var(--lilac)" }}>
                Rest
              </div>
              <div className="num" style={{ fontSize: 44, fontWeight: 700, letterSpacing: "-0.03em" }}>
                {clock(left)}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="btn"
                style={{ background: "transparent", color: "#fff", borderColor: "var(--line)" }}
                onClick={() => setRestUntil((u) => (u ?? Date.now()) + 30000)}
              >
                +30s
              </button>
              <button type="button" className="btn" onClick={() => setRestUntil(null)}>
                Skip
              </button>
            </div>
          </div>
          <div style={{ height: 4, background: "var(--surface-3)", borderRadius: 999 }}>
            <div
              style={{
                height: 4,
                width: `${Math.max(0, (left / restTotal) * 100)}%`,
                background: "var(--lilac)",
                borderRadius: 999,
              }}
            />
          </div>
        </div>
      )}

      {editing && <EditSet s={editing} onClose={() => setEditing(null)} onSave={saveEdit} />}
      {list && (
        <Sheet
          title="Exercises"
          onClose={() => setList(false)}
          foot={
            <button
              type="button"
              className="btn dark"
              onClick={() => {
                setList(false);
                setAdding(true);
              }}
            >
              Add an exercise
            </button>
          }
        >
          {plan.map((p, i) => (
            <button
              key={i}
              type="button"
              className="row click"
              onClick={() => {
                setSt({ ...st, at: i });
                setList(false);
              }}
            >
              <div className="r-main">
                <div className="r-title">{ex?.byId[p.ex]?.name ?? p.ex}</div>
                <div className="r-sub">
                  {st.sets.filter((s) => s.item_no === i).length} / {p.sets.length} sets
                </div>
              </div>
              {i === st.at && <span className="tag">NOW</span>}
            </button>
          ))}
        </Sheet>
      )}
      {adding && (
        <Sheet title="Add an exercise" onClose={() => setAdding(false)}>
          <ExerciseBrowser onPick={(x) => addExercise(x.id)} />
        </Sheet>
      )}
      {finishing && (
        <FinishSheet
          onClose={() => setFinishing(false)}
          onFinish={finish}
          onDiscard={async () => {
            await removeSession(st.session.id);
            qc.invalidateQueries();
            nav("/training");
          }}
        />
      )}
    </div>
  );
}

function Stepper({
  label,
  value,
  step,
  onChange,
  decimals,
}: {
  label: string;
  value: number;
  step: number;
  onChange: (v: number) => void;
  decimals?: boolean;
}) {
  return (
    <div
      style={{
        border: "1px solid var(--hair)",
        borderRadius: 14,
        padding: 10,
        display: "flex",
        flexDirection: "column",
        gap: 6,
      }}
    >
      <span className="label" style={{ textAlign: "center" }}>
        {label}
      </span>
      <div style={{ display: "grid", gridTemplateColumns: "48px 1fr 48px", alignItems: "center", gap: 4 }}>
        <button
          type="button"
          className="btn"
          style={{ minHeight: 48, padding: 0, fontSize: 20 }}
          aria-label={`Less ${label}`}
          onClick={() => onChange(Math.max(0, Math.round((value - step) * 100) / 100))}
        >
          −
        </button>
        <input
          className="num"
          inputMode={decimals ? "decimal" : "numeric"}
          aria-label={label}
          value={value}
          onChange={(e) => onChange(Number(e.target.value.replace(",", ".")) || 0)}
          style={{
            border: 0,
            textAlign: "center",
            fontSize: 28,
            fontWeight: 700,
            width: "100%",
            outline: "none",
            minWidth: 0,
          }}
        />
        <button
          type="button"
          className="btn"
          style={{ minHeight: 48, padding: 0, fontSize: 20 }}
          aria-label={`More ${label}`}
          onClick={() => onChange(Math.round((value + step) * 100) / 100)}
        >
          +
        </button>
      </div>
    </div>
  );
}

function EditSet({
  s,
  onClose,
  onSave,
}: {
  s: LoggedSet;
  onClose: () => void;
  onSave: (s: LoggedSet | null, remove?: boolean) => void;
}) {
  const [w, setW] = useState(s.weight);
  const [r, setR] = useState(s.reps);
  const [warm, setWarm] = useState(s.kind === "warmup");
  return (
    <Sheet
      title={`Set ${s.set_no}`}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn" onClick={() => onSave(null, true)}>
            Delete
          </button>
          <button
            type="button"
            className="btn dark"
            onClick={() => onSave({ ...s, weight: w, reps: r, kind: warm ? "warmup" : "work" })}
          >
            Save
          </button>
        </>
      }
    >
      <div className="grid2">
        <Stepper label="Weight · kg" value={w} step={2.5} onChange={setW} decimals />
        <Stepper label="Reps" value={r} step={1} onChange={(v) => setR(Math.max(0, Math.round(v)))} />
      </div>
      <label style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <input type="checkbox" checked={warm} onChange={(e) => setWarm(e.target.checked)} /> Warm-up (not counted in
        records)
      </label>
    </Sheet>
  );
}

export async function removeSession(id: string) {
  try {
    localStorage.removeItem(key(id));
  } catch {
    /* storage off */
  }
  must(await supabase.from("sessions").delete().eq("id", id));
}

function FinishSheet({
  onClose,
  onFinish,
  onDiscard,
}: {
  onClose: () => void;
  onFinish: (feel: number | null, note: string) => void;
  onDiscard: () => void;
}) {
  const [feel, setFeel] = useState<number | null>(null);
  const [note, setNote] = useState("");
  return (
    <Sheet
      title="Done for today?"
      onClose={onClose}
      foot={
        <>
          <Confirm onConfirm={onDiscard} ask="Tap again: delete it all">
            Throw away (was a test)
          </Confirm>
          <button type="button" className="btn dark" onClick={() => onFinish(feel, note)}>
            Finish session
          </button>
        </>
      }
    >
      <div className="label">How did it feel?</div>
      <div style={{ display: "flex", gap: 8 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={feel === n}
            onClick={() => setFeel(n)}
            style={{
              width: 48,
              height: 48,
              borderRadius: "50%",
              fontWeight: 700,
              border: `1px solid ${feel === n ? "var(--lilac)" : "var(--hair)"}`,
              background: feel === n ? "var(--lilac)" : "var(--surface-2)",
              color: feel === n ? "var(--on-light)" : "var(--ink)",
            }}
          >
            {n}
          </button>
        ))}
      </div>
      <textarea
        className="input"
        placeholder="Anything to remember (optional)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
    </Sheet>
  );
}

function Summary({ st }: { st: Local }) {
  const ex = useExercises().data;
  const nav = useNavigate();
  const qc = useQueryClient();
  const [prs, setPrs] = useState<ReturnType<typeof records>>([]);
  useEffect(() => {
    const exs = [...new Set(st.sets.map((s) => s.ex))];
    bestsBefore(exs, st.session.started_at)
      .then((b) => setPrs(records(st.sets, b)))
      .catch(() => {});
  }, [st]);
  const work = st.sets.filter((s) => s.kind === "work");
  const byEx = st.session.plan
    .map((p, i) => ({ p, sets: st.sets.filter((s) => s.item_no === i) }))
    .filter((x) => x.sets.length);
  return (
    <div
      style={{
        maxWidth: 640,
        margin: "0 auto",
        padding: "28px 20px 60px",
        display: "flex",
        flexDirection: "column",
        gap: 28,
      }}
    >
      <Link to="/training" className="label">
        ← Training
      </Link>
      <div>
        <div className="label">
          {new Date(st.session.started_at).toLocaleDateString("en-GB", {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
        </div>
        <h1 className="big">{st.session.name}</h1>
      </div>
      <section className="stats" style={{ ["--cols" as string]: 3 }}>
        <div>
          <span className="label">Time</span>
          <span className="stat">{minutesBetween(st.session.started_at, st.session.ended_at)}</span>
          <span className="small">minutes</span>
        </div>
        <div>
          <span className="label">Sets</span>
          <span className="stat">{work.length}</span>
          <span className="small">work sets</span>
        </div>
        <div>
          <span className="label">Moved</span>
          <span className="stat">{volume(st.sets).toLocaleString("en-US")}</span>
          <span className="small">kg in total{st.session.kcal ? ` · about ${st.session.kcal} kcal burned` : ""}</span>
        </div>
      </section>
      {prs.length > 0 && (
        <div className="card soft" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="label violet">New bests</div>
          {prs.map((p) => (
            <div key={p.ex} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
              <b>{ex?.byId[p.ex]?.name ?? p.ex}</b>
              <span className="num">
                {p.weight} kg × {p.reps}
              </span>
            </div>
          ))}
        </div>
      )}
      <section>
        {byEx.map(({ p, sets }) => (
          <div key={p.ex} className="row" style={{ alignItems: "flex-start" }}>
            <div className="r-title">{ex?.byId[p.ex]?.name ?? p.ex}</div>
            <div className="num small" style={{ textAlign: "right" }}>
              {sets.map((s) => `${s.weight}×${s.reps}`).join("  ")}
            </div>
          </div>
        ))}
      </section>
      {st.session.note && <p>{st.session.note}</p>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const l = { ...st, session: { ...st.session, ended_at: null } };
            try {
              localStorage.setItem(key(st.session.id), JSON.stringify(l));
            } catch {
              /* */
            }
            enqueue({ table: "sessions", row: { id: st.session.id, ended_at: null }, mode: "update" });
            location.reload();
          }}
        >
          Reopen to fix sets
        </button>
        <Confirm
          onConfirm={async () => {
            await removeSession(st.session.id);
            qc.invalidateQueries();
            nav("/training");
          }}
          ask="Tap again: delete this session"
        >
          Delete session
        </Confirm>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Confirm, Sheet } from "@/components/Sheet";
import { enqueue } from "@/lib/queue";
import { bestsBefore } from "./api";
import { useExercises } from "./library";
import { minutesBetween, records, volume, type LoggedSet } from "./model";
import { Local, key, removeSession } from "./SessionPage";

export function Stepper({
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

export function EditSet({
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

export function FinishSheet({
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

export function Summary({ st }: { st: Local }) {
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

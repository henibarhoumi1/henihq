import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Confirm } from "@/components/Sheet";
import { useCardio, useProfile, type CardioRow } from "@/body/api";
import { CardioSheet, cardioName } from "@/body/CardioSheet";
import { liftingKcal } from "@/body/model";
import { removeSession } from "./SessionPage";
import { useState } from "react";
import { useRecentSets, useSessions, useWorkouts } from "./api";
import { useExercises } from "./library";
import { bestOf, minutesBetween, nextWorkout, volume } from "./model";

/** Start a session from a workout: made on the phone first, so it works without signal. */
export { useStart } from "./start";
import { useStart } from "./start";

export function TrainingPage() {
  const qc = useQueryClient();
  const cardio = useCardio(60).data ?? [];
  const kg = useProfile().data?.weight_kg ?? null;
  const [cardioOpen, setCardioOpen] = useState<CardioRow | null | "new">(null);
  const workouts = useWorkouts().data ?? [];
  const sessions = useSessions().data ?? [];
  const sets = useRecentSets().data ?? [];
  const ex = useExercises().data;
  const start = useStart();
  const last = sessions[0] ?? null;
  const next = nextWorkout(workouts, sessions.find((s) => s.workout_id)?.workout_id ?? null);
  const open = sessions.find((s) => !s.ended_at && Date.now() - Date.parse(s.started_at) < 6 * 3600e3);

  const weekSessions = sessions.filter((s) => Date.now() - Date.parse(s.started_at) < 7 * 864e5);
  const weekCardio = cardio.filter((c) => Date.now() - Date.parse(c.day) < 7 * 864e5);
  const week = weekSessions.length + weekCardio.length;
  const weekKcal =
    weekCardio.reduce((t, c) => t + c.kcal, 0) +
    weekSessions.reduce(
      (t, s) => t + (s.kcal ?? (kg && s.ended_at ? liftingKcal(kg, minutesBetween(s.started_at, s.ended_at)) : 0)),
      0,
    );
  const bests = useMemo(() => {
    const by: Record<string, typeof sets> = {};
    for (const s of sets) (by[s.ex] ??= []).push(s);
    return Object.entries(by)
      .map(([id, list]) => ({ id, ...bestOf(list), n: list.length }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 6);
  }, [sets]);

  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Gym</div>
          <h1 className="big">Training</h1>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={() => setCardioOpen("new")}>
            Log cardio
          </button>
          <Link to="/training/library" className="btn">
            Exercises
          </Link>
          <Link to="/training/w/new" className="btn">
            New workout
          </Link>
        </div>
      </div>

      <section className="stats stack" style={{ ["--cols" as string]: 3 }}>
        <div>
          <span className="label">{open ? "In progress" : "Next up"}</span>
          <span style={{ fontSize: "var(--t-title)", fontWeight: 700, letterSpacing: "-0.02em" }}>
            {open ? open.name : (next?.name ?? "Build a workout")}
          </span>
          {!open && next && (
            <span className="small">
              {next.items.length} {next.items.length === 1 ? "exercise" : "exercises"} ·{" "}
              {next.items.reduce((t, i) => t + i.sets.length, 0)} sets
            </span>
          )}
          {open ? (
            <Link to={`/training/s/${open.id}`} className="btn dark" style={{ alignSelf: "flex-start", marginTop: 8 }}>
              Back to it
            </Link>
          ) : (
            next && (
              <button
                type="button"
                className="btn dark"
                style={{ alignSelf: "flex-start", marginTop: 8 }}
                onClick={() => start(next)}
              >
                Start session
              </button>
            )
          )}
        </div>
        <div>
          <span className="label">This week</span>
          <span className="stat">{week}</span>
          <span className="small">
            sessions and cardio in 7 days · about {weekKcal.toLocaleString("en-US")} kcal burned
          </span>
        </div>
        <div>
          <span className="label">Last time</span>
          <span className="stat" style={{ fontSize: 28 }}>
            {last ? last.name : "—"}
          </span>
          <span className="small">
            {last
              ? `${new Date(last.started_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} · ${minutesBetween(last.started_at, last.ended_at)} min · ${volume(sets.filter((s) => s.session_id === last.id)).toLocaleString("en-US")} kg moved`
              : "No sessions yet"}
          </span>
        </div>
      </section>

      <section className="two">
        <div>
          <div className="sec-head">
            <h2 className="sec">Your workouts</h2>
            <button type="button" className="btn small" onClick={() => start(null)}>
              Free session
            </button>
          </div>
          {workouts.map((w) => (
            <div key={w.id} className="row">
              <Link to={`/training/w/${w.id}`} className="r-main">
                <div className="r-title">{w.name}</div>
                <div className="r-sub">
                  {w.items
                    .map((i) => ex?.byId[i.ex]?.name ?? i.ex)
                    .slice(0, 3)
                    .join(" · ")}
                  {w.items.length > 3 ? ` +${w.items.length - 3}` : ""}
                </div>
              </Link>
              <button type="button" className="btn small line" onClick={() => start(w)}>
                Start
              </button>
            </div>
          ))}
          {workouts.length === 0 && (
            <p className="empty">
              No workouts yet. <Link to="/training/w/new">Build your first</Link>.
            </p>
          )}
        </div>
        <div>
          <div className="sec-head">
            <h2 className="sec">Best lifts · 4 months</h2>
            <Link to="/training/library" className="small">
              All exercises
            </Link>
          </div>
          {bests.length === 0 && <p className="empty">Your best sets show up here after your first session.</p>}
          {bests.map((b) => (
            <Link key={b.id} to={`/training/library?ex=${encodeURIComponent(b.id)}`} className="row">
              <div className="r-main">
                <div className="r-title">{ex?.byId[b.id]?.name ?? b.id}</div>
                <div className="r-sub">
                  {b.n} {b.n === 1 ? "set" : "sets"} logged
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="num" style={{ fontWeight: 700 }}>
                  {b.weight} kg × {b.reps}
                </div>
                <div className="small num" style={{ whiteSpace: "nowrap" }}>
                  ≈ {Math.round(b.e)} kg max
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="two">
        <div>
          <div className="sec-head">
            <h2 className="sec">Sessions</h2>
          </div>
          {sessions.length === 0 && <p className="empty">Nothing logged yet.</p>}
          {sessions.slice(0, 15).map((s) => {
            const ss = sets.filter((x) => x.session_id === s.id);
            return (
              <div key={s.id} className="row">
                <Link to={`/training/s/${s.id}`} className="r-main">
                  <div className="r-title">{s.name}</div>
                  <div className="r-sub">
                    {new Date(s.started_at).toLocaleDateString("en-GB", {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    })}{" "}
                    · {minutesBetween(s.started_at, s.ended_at)} min ·{" "}
                    {(() => {
                      const n = ss.filter((x) => x.kind === "work").length;
                      return `${n} ${n === 1 ? "set" : "sets"}`;
                    })()}
                    {s.kcal ? ` · ${s.kcal} kcal` : ""}
                    {s.ended_at ? "" : " · open"}
                  </div>
                </Link>
                <Confirm
                  className="btn small"
                  ask="Delete?"
                  onConfirm={async () => {
                    await removeSession(s.id);
                    qc.invalidateQueries();
                  }}
                >
                  ×
                </Confirm>
              </div>
            );
          })}
        </div>
        <div>
          <div className="sec-head">
            <h2 className="sec">Cardio</h2>
            <button type="button" className="btn small" onClick={() => setCardioOpen("new")}>
              Log cardio
            </button>
          </div>
          {cardio.length === 0 && (
            <p className="empty">Runs, rides, rowing, padel, football… with the calories each one burns.</p>
          )}
          {cardio.slice(0, 15).map((c) => (
            <button key={c.id} type="button" className="row click" onClick={() => setCardioOpen(c)}>
              <div className="r-main">
                <div className="r-title">{cardioName(c.kind)}</div>
                <div className="r-sub">
                  {new Date(c.day + "T00:00").toLocaleDateString("en-GB", {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                  })}{" "}
                  · {c.minutes} min{c.distance_km ? ` · ${c.distance_km} km` : ""} · {c.intensity}
                </div>
              </div>
              <span className="num" style={{ fontWeight: 700 }}>
                {c.kcal} kcal
              </span>
            </button>
          ))}
        </div>
      </section>
      {cardioOpen && (
        <CardioSheet row={cardioOpen === "new" ? null : cardioOpen} weight={kg} onClose={() => setCardioOpen(null)} />
      )}
    </>
  );
}

import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Confirm, Sheet } from "@/components/Sheet";
import { must, supabase } from "@/lib/supabase";
import { useWorkouts } from "./api";
import { EquipIcon } from "./EquipIcon";
import { ExerciseBrowser } from "./LibraryPage";
import { title, useExercises } from "./library";
import type { PlanItem } from "./model";
import { useStart } from "./TrainingPage";

/** Build a day: pick exercises, set sets, reps, weight and rest, put them in order. */
export function WorkoutBuilder() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const all = useWorkouts().data;
  const ex = useExercises().data;
  const start = useStart();
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [items, setItems] = useState<PlanItem[]>([]);
  const [picking, setPicking] = useState(false);
  const [ready, setReady] = useState(id === "new");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const w = all?.find((x) => x.id === id);
    if (w && !ready) {
      setName(w.name);
      setNote(w.note);
      setItems(w.items);
      setReady(true);
    }
  }, [all, id, ready]);

  const setItem = (i: number, p: Partial<PlanItem>) => setItems(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const move = (i: number, d: number) => {
    const n = [...items];
    const [x] = n.splice(i, 1);
    n.splice(i + d, 0, x);
    setItems(n);
  };

  async function save() {
    if (!name.trim()) {
      setMsg("Name it first.");
      return null;
    }
    const row = { name: name.trim(), note, items, position: id === "new" ? (all?.length ?? 0) : undefined };
    const saved =
      id === "new"
        ? must(await supabase.from("workouts").insert(row).select().single())
        : must(await supabase.from("workouts").update(row).eq("id", id!).select().single());
    qc.invalidateQueries({ queryKey: ["workouts"] });
    setMsg("Saved.");
    if (id === "new") nav(`/training/w/${(saved as { id: string }).id}`, { replace: true });
    return saved as { id: string };
  }
  async function remove() {
    // Past sessions keep their own copy of the plan, so deleting the day never touches history.
    must(await supabase.from("workouts").delete().eq("id", id!));
    qc.invalidateQueries({ queryKey: ["workouts"] });
    nav("/training");
  }

  if (!ready) return <p className="label">Opening…</p>;
  return (
    <>
      <div className="head">
        <div className="t">
          <Link to="/training" className="label">
            ← Training
          </Link>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name this day"
            aria-label="Workout name"
            style={{
              border: 0,
              padding: 0,
              fontSize: "clamp(36px,5vw,52px)",
              fontWeight: 700,
              letterSpacing: "-0.035em",
              outline: "none",
              width: "100%",
              background: "none",
            }}
          />
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {id !== "new" && (
            <Confirm onConfirm={remove} ask="Tap again to delete this day">
              Delete
            </Confirm>
          )}
          <button type="button" className="btn" onClick={save}>
            Save
          </button>
          <button
            type="button"
            className="btn dark"
            disabled={!items.length}
            onClick={async () => {
              const s = await save();
              if (s) start({ id: s.id, name, note, items, position: 0, archived: false });
            }}
          >
            Save and start
          </button>
        </div>
      </div>
      {msg && (
        <p className="small" role="status">
          {msg}
        </p>
      )}
      <input
        className="input"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="A note for this day (optional)"
        aria-label="Note"
      />

      <section style={{ display: "flex", flexDirection: "column" }}>
        {items.map((it, i) => {
          const e = ex?.byId[it.ex];
          return (
            <div
              key={i}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 12,
                padding: "18px 0",
                borderBottom: "1px solid var(--hair)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
                <div style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
                  <span className="label" style={{ width: 22 }}>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span style={{ color: "var(--violet-ink)" }}>
                    <EquipIcon name={e?.equipment ?? "other"} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 17, fontWeight: 700 }}>{e?.name ?? it.ex}</div>
                    <div className="small">{e ? e.muscles.map(title).join(", ") : ""}</div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="btn small"
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                    aria-label="Move up"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn small"
                    disabled={i === items.length - 1}
                    onClick={() => move(i, 1)}
                    aria-label="Move down"
                  >
                    ↓
                  </button>
                  <button type="button" className="btn small" onClick={() => setItems(items.filter((_, j) => j !== i))}>
                    Remove
                  </button>
                </div>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", paddingLeft: 34 }}>
                {it.sets.map((s, k) => (
                  <div
                    key={k}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      border: "1px solid var(--hair)",
                      borderRadius: 8,
                      padding: "4px 6px",
                    }}
                  >
                    <input
                      className="num"
                      aria-label={`Set ${k + 1} weight`}
                      inputMode="decimal"
                      value={s.weight}
                      onChange={(x) =>
                        setItem(i, {
                          sets: it.sets.map((y, m) =>
                            m === k ? { ...y, weight: Number(x.target.value.replace(",", ".")) || 0 } : y,
                          ),
                        })
                      }
                      style={{ width: 46, border: 0, textAlign: "right", outline: "none" }}
                    />
                    <span className="small">kg ×</span>
                    <input
                      className="num"
                      aria-label={`Set ${k + 1} reps`}
                      inputMode="numeric"
                      value={s.reps}
                      onChange={(x) =>
                        setItem(i, {
                          sets: it.sets.map((y, m) => (m === k ? { ...y, reps: Number(x.target.value) || 0 } : y)),
                        })
                      }
                      style={{ width: 30, border: 0, outline: "none" }}
                    />
                  </div>
                ))}
                <button
                  type="button"
                  className="btn small"
                  onClick={() =>
                    setItem(i, { sets: [...it.sets, it.sets[it.sets.length - 1] ?? { reps: 10, weight: 0 }] })
                  }
                >
                  + set
                </button>
                {it.sets.length > 1 && (
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => setItem(i, { sets: it.sets.slice(0, -1) })}
                  >
                    − set
                  </button>
                )}
                <label className="small" style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: "auto" }}>
                  Rest
                  <select
                    className="input"
                    style={{ minHeight: 34, width: 90, padding: "4px 8px" }}
                    value={it.rest}
                    onChange={(x) => setItem(i, { rest: Number(x.target.value) })}
                  >
                    {[30, 45, 60, 75, 90, 120, 150, 180, 240].map((r) => (
                      <option key={r} value={r}>
                        {r < 60 ? `${r}s` : `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")}`}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          );
        })}
        <button
          type="button"
          className="btn line"
          style={{ alignSelf: "flex-start", marginTop: 18 }}
          onClick={() => setPicking(true)}
        >
          Add exercises
        </button>
      </section>

      {picking && (
        <Sheet
          title="Add exercises"
          onClose={() => setPicking(false)}
          foot={
            <button type="button" className="btn dark" onClick={() => setPicking(false)}>
              Done
            </button>
          }
        >
          <ExerciseBrowser
            picked={items.map((x) => x.ex)}
            onPick={(e) =>
              setItems((cur) =>
                cur.some((x) => x.ex === e.id)
                  ? cur
                  : [
                      ...cur,
                      {
                        ex: e.id,
                        rest: e.equipment === "barbell" ? 120 : 90,
                        sets: [
                          { reps: 10, weight: 0 },
                          { reps: 10, weight: 0 },
                          { reps: 10, weight: 0 },
                        ],
                      },
                    ],
              )
            }
          />
        </Sheet>
      )}
    </>
  );
}

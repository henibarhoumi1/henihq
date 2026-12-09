import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Confirm, Field, Sheet } from "@/components/Sheet";
import { must, supabase } from "@/lib/supabase";
import { useExerciseSets } from "./api";
import { EquipIcon } from "./EquipIcon";
import { EQUIPMENT, imageUrl, MUSCLES, search, title, useExercises, useSteps, type Exercise } from "./library";
import { bestOf, e1rm } from "./model";

/** Browse every exercise; also the picker the workout builder opens. */
export function ExerciseBrowser({ onPick, picked = [] }: { onPick?: (e: Exercise) => void; picked?: string[] }) {
  const ex = useExercises();
  const [q, setQ] = useState("");
  const [muscle, setMuscle] = useState("");
  const [equip, setEquip] = useState("");
  const [open, setOpen] = useState<Exercise | null>(null);
  const [adding, setAdding] = useState(false);
  const list = useMemo(
    () =>
      search(
        (ex.data?.all ?? []).filter((e) => e.category !== "stretching" || q),
        q,
        muscle,
        equip,
      ),
    [ex.data, q, muscle, equip],
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", gap: 8 }}>
        <input
          className="input"
          placeholder="Search 880 exercises"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search exercises"
          autoFocus={!!onPick}
        />
        <button type="button" className="btn" style={{ whiteSpace: "nowrap" }} onClick={() => setAdding(true)}>
          Your own
        </button>
      </div>
      <div className="chips" role="group" aria-label="Equipment">
        {EQUIPMENT.map((e) => (
          <button
            type="button"
            key={e}
            className={"chip" + (equip === e ? " on" : "")}
            onClick={() => setEquip(equip === e ? "" : e)}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <EquipIcon name={e} size={16} />
            {title(e)}
          </button>
        ))}
      </div>
      <div className="chips" role="group" aria-label="Muscle">
        {MUSCLES.map((m) => (
          <button
            type="button"
            key={m}
            className={"chip" + (muscle === m ? " on" : "")}
            onClick={() => setMuscle(muscle === m ? "" : m)}
          >
            {title(m)}
          </button>
        ))}
      </div>
      <div className="label">
        {list.length} {list.length === 1 ? "exercise" : "exercises"}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 10 }}>
        {list.slice(0, 90).map((e) => (
          <div key={e.id} className="card" style={{ display: "flex", gap: 12, alignItems: "center", padding: 10 }}>
            <button
              type="button"
              onClick={() => setOpen(e)}
              style={{
                border: 0,
                background: "none",
                padding: 0,
                display: "flex",
                gap: 12,
                alignItems: "center",
                flex: 1,
                minWidth: 0,
                textAlign: "left",
              }}
            >
              <Thumb e={e} />
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 14, fontWeight: 700, lineHeight: 1.25 }}>{e.name}</span>
                <span className="small" style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                  <EquipIcon name={e.equipment} size={14} />
                  {title(e.muscles[0] ?? e.equipment)}
                </span>
              </span>
            </button>
            {onPick && (
              <button
                type="button"
                className={"btn small" + (picked.includes(e.id) ? " dark" : "")}
                onClick={() => onPick(e)}
                aria-label={`Add ${e.name}`}
              >
                {picked.includes(e.id) ? "Added" : "Add"}
              </button>
            )}
          </div>
        ))}
      </div>
      {list.length > 90 && <p className="small">Showing 90. Search or filter to narrow it.</p>}
      {open && <ExerciseSheet e={open} onClose={() => setOpen(null)} onPick={onPick} />}
      {adding && <CustomSheet onClose={() => setAdding(false)} />}
    </div>
  );
}

function Thumb({ e }: { e: Exercise }) {
  const src = e.images[0] ? imageUrl(e.images[0]) : "";
  return (
    <span
      style={{
        width: 56,
        height: 56,
        borderRadius: 8,
        background: "var(--lilac-soft)",
        flexShrink: 0,
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "var(--label)",
      }}
    >
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          width={56}
          height={56}
          style={{ objectFit: "cover", width: 56, height: 56 }}
          onError={(x) => {
            x.currentTarget.style.display = "none";
          }}
        />
      ) : (
        <EquipIcon name={e.equipment} size={26} />
      )}
    </span>
  );
}

export function ExerciseSheet({
  e,
  onClose,
  onPick,
}: {
  e: Exercise;
  onClose: () => void;
  onPick?: (e: Exercise) => void;
}) {
  const hist = useExerciseSets(e.id).data ?? [];
  const steps = useSteps(e.id, e.mine).data ?? e.steps;
  const best = bestOf(hist);
  const [photo, setPhoto] = useState("");
  if (e.photo && !photo)
    supabase.storage
      .from("training")
      .createSignedUrl(e.photo, 600)
      .then(({ data }) => data && setPhoto(data.signedUrl));
  // One point per session: its best estimate.
  const points = useMemo(() => {
    const by: Record<string, number> = {};
    for (const s of hist)
      if (s.kind === "work") by[s.session_id] = Math.max(by[s.session_id] ?? 0, e1rm(s.weight, s.reps));
    const days: Record<string, string> = {};
    for (const s of hist) days[s.session_id] ??= s.done_at;
    return Object.entries(by)
      .map(([sid, v]) => ({ at: days[sid], v }))
      .sort((a, b) => (a.at < b.at ? -1 : 1))
      .slice(-20);
  }, [hist]);
  return (
    <Sheet
      title={e.name}
      onClose={onClose}
      foot={
        onPick ? (
          <button
            type="button"
            className="btn dark"
            onClick={() => {
              onPick(e);
              onClose();
            }}
          >
            Add to workout
          </button>
        ) : undefined
      }
    >
      <div className="small" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <EquipIcon name={e.equipment} size={18} /> {title(e.equipment)} · {e.muscles.map(title).join(", ")}
        {e.secondary.length ? ` · also ${e.secondary.join(", ")}` : ""}
        {e.level ? ` · ${e.level}` : ""}
      </div>
      {photo && <img src={photo} alt={`${e.name} at your gym`} style={{ width: "100%", borderRadius: 12 }} />}
      {e.images.length > 0 && (
        <div className="grid2">
          {e.images.map((p, i) => (
            <img
              key={p}
              src={imageUrl(p)}
              alt={i === 0 ? "Start position" : "End position"}
              style={{ width: "100%", borderRadius: 12, background: "var(--lilac-soft)" }}
            />
          ))}
        </div>
      )}
      {best.e > 0 && (
        <div className="card soft" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span className="label violet">Your best</span>
            <span className="num" style={{ fontWeight: 700 }}>
              {best.weight} kg × {best.reps} · ≈ {Math.round(best.e)} kg max
            </span>
          </div>
          {points.length > 1 && <Spark points={points.map((p) => p.v)} />}
        </div>
      )}
      {steps.length > 0 && (
        <ol style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 8, fontSize: 14 }}>
          {steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      )}
      {e.notes && <p style={{ margin: 0 }}>{e.notes}</p>}
      {hist.length > 0 && (
        <div>
          <div className="label" style={{ paddingBottom: 8, borderBottom: "1px solid var(--line)" }}>
            Recent sets
          </div>
          {hist
            .filter((s) => s.kind === "work")
            .slice(0, 12)
            .map((s) => (
              <div key={s.id} className="row" style={{ padding: "10px 0" }}>
                <span className="small">
                  {new Date(s.done_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                </span>
                <span className="num">
                  {s.weight} kg × {s.reps}
                </span>
              </div>
            ))}
        </div>
      )}
      {!e.mine && <p className="small">Exercise data and pictures: free-exercise-db, public domain.</p>}
      {e.mine && <DeleteMine e={e} onDone={onClose} />}
    </Sheet>
  );
}

function Spark({ points }: { points: number[] }) {
  const w = 300,
    h = 60,
    min = Math.min(...points),
    max = Math.max(...points),
    span = max - min || 1;
  const d = points
    .map((v, i) => `${i ? "L" : "M"}${(i / (points.length - 1)) * w},${h - 4 - ((v - min) / span) * (h - 8)}`)
    .join(" ");
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width="100%"
      height={h}
      role="img"
      aria-label={`Estimated max went from ${Math.round(points[0])} to ${Math.round(points[points.length - 1])} kg`}
    >
      <path d={d} fill="none" stroke="var(--violet)" strokeWidth={2} />
    </svg>
  );
}

function CustomSheet({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [equipment, setEquipment] = useState("machine");
  const [muscle, setMuscle] = useState("chest");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState("");
  async function submit() {
    try {
      let photo = "";
      if (file) {
        photo = `machines/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
        must(await supabase.storage.from("training").upload(photo, file));
      }
      must(
        await supabase
          .from("custom_exercises")
          .insert({ name: name.trim(), equipment, muscles: [muscle], notes, photo }),
      );
      qc.invalidateQueries({ queryKey: ["exercises"] });
      onClose();
    } catch (x) {
      setErr((x as Error).message);
    }
  }
  return (
    <Sheet
      title="Your own exercise"
      onClose={onClose}
      foot={
        <button type="button" className="btn dark" disabled={!name.trim()} onClick={submit}>
          Save
        </button>
      }
    >
      <p className="small">
        A machine at your gym, or a move that isn't in the library. Snap a photo of it so you know which one.
      </p>
      <Field label="Name">
        <input
          className="input"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Hammer Strength chest press"
        />
      </Field>
      <div className="grid2">
        <Field label="Equipment">
          <select className="input" value={equipment} onChange={(e) => setEquipment(e.target.value)}>
            {EQUIPMENT.map((x) => (
              <option key={x} value={x}>
                {title(x)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Main muscle">
          <select className="input" value={muscle} onChange={(e) => setMuscle(e.target.value)}>
            {MUSCLES.map((x) => (
              <option key={x} value={x}>
                {title(x)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Photo">
        <input
          className="input"
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </Field>
      <Field label="Notes">
        <textarea
          className="input"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Seat on 4, handles in the middle"
        />
      </Field>
      {err && <p className="err">{err}</p>}
    </Sheet>
  );
}

export function LibraryPage() {
  const [params] = useSearchParams();
  const ex = useExercises().data;
  const focus = params.get("ex");
  const [shown, setShown] = useState<string | null>(focus);
  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Training</div>
          <h1 className="big">Exercises</h1>
        </div>
      </div>
      <ExerciseBrowser />
      {shown && ex?.byId[shown] && <ExerciseSheet e={ex.byId[shown]} onClose={() => setShown(null)} />}
    </>
  );
}

function DeleteMine({ e, onDone }: { e: Exercise; onDone: () => void }) {
  const qc = useQueryClient();
  return (
    <Confirm
      onConfirm={async () => {
        if (e.photo) await supabase.storage.from("training").remove([e.photo]);
        must(await supabase.from("custom_exercises").delete().eq("id", e.id));
        qc.invalidateQueries({ queryKey: ["exercises"] });
        onDone();
      }}
    >
      Delete this exercise
    </Confirm>
  );
}

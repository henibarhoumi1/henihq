import { useState } from "react";
import { Confirm, Field, Seg, Sheet } from "@/components/Sheet";
import { iso } from "@/lib/money";
import { useBodyActions, useFoods, useWeights, type Food } from "./api";
import { FoodSheet } from "./FoodSheet";
import { ACTIVITY, targets, type Profile } from "./model";

/** The calorie system: move the sliders, see maintenance, the target for your pace, and macros. */
export function Calculator({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const act = useBodyActions();
  const [p, setP] = useState<Profile>({
    ...profile,
    birth_year: profile.birth_year ?? 1996,
    height_cm: profile.height_cm ?? 178,
    weight_kg: profile.weight_kg ?? 78,
  });
  const t = targets(p)!;
  const set = (x: Partial<Profile>) => setP({ ...p, ...x });
  const ai = ACTIVITY.reduce(
    (best, a, i) => (Math.abs(a.v - p.activity) < Math.abs(ACTIVITY[best].v - p.activity) ? i : best),
    0,
  );
  const paceText =
    p.rate_kg_week === 0
      ? "Keep my weight"
      : p.rate_kg_week < 0
        ? `Lose ${-p.rate_kg_week} kg a week`
        : `Gain ${p.rate_kg_week} kg a week`;
  async function save() {
    await act.saveProfile({
      sex: p.sex,
      birth_year: p.birth_year,
      height_cm: p.height_cm,
      weight_kg: p.weight_kg,
      activity: p.activity,
      rate_kg_week: p.rate_kg_week,
      protein_per_kg: p.protein_per_kg,
      water_goal_ml: p.water_goal_ml,
      creatine_goal_g: p.creatine_goal_g,
    });
    if (p.weight_kg !== profile.weight_kg && p.weight_kg) await act.weigh(iso(new Date()), p.weight_kg);
    onClose();
  }
  return (
    <Sheet
      title="Calorie calculator"
      onClose={onClose}
      foot={
        <button type="button" className="btn dark" onClick={save}>
          Use these numbers
        </button>
      }
    >
      <Seg
        label="Sex"
        value={p.sex}
        onChange={(sex) => set({ sex })}
        options={[
          { id: "male", name: "Male" },
          { id: "female", name: "Female" },
        ]}
      />
      <Field label={`Weight · ${p.weight_kg} kg`}>
        <input
          type="range"
          min={40}
          max={160}
          step={0.5}
          value={p.weight_kg ?? 78}
          onChange={(e) => set({ weight_kg: Number(e.target.value) })}
          aria-label="Weight"
        />
      </Field>
      <Field label={`Height · ${p.height_cm} cm`}>
        <input
          type="range"
          min={140}
          max={210}
          step={1}
          value={p.height_cm ?? 178}
          onChange={(e) => set({ height_cm: Number(e.target.value) })}
          aria-label="Height"
        />
      </Field>
      <Field label={`Age · ${new Date().getFullYear() - (p.birth_year ?? 1996)}`}>
        <input
          type="range"
          min={16}
          max={80}
          step={1}
          value={new Date().getFullYear() - (p.birth_year ?? 1996)}
          onChange={(e) => set({ birth_year: new Date().getFullYear() - Number(e.target.value) })}
          aria-label="Age"
        />
      </Field>
      <Field label={`Activity · ${ACTIVITY[ai].name}`}>
        <input
          type="range"
          min={0}
          max={4}
          step={1}
          value={ai}
          onChange={(e) => set({ activity: ACTIVITY[Number(e.target.value)].v })}
          aria-label="Activity"
        />
      </Field>
      <span className="small" style={{ marginTop: -10 }}>
        {ACTIVITY[ai].hint}
      </span>
      <Field label={`Goal · ${paceText}`}>
        <input
          type="range"
          min={-1}
          max={0.75}
          step={0.25}
          value={p.rate_kg_week}
          onChange={(e) => set({ rate_kg_week: Number(e.target.value) })}
          aria-label="Weekly weight change"
        />
      </Field>
      <div className="chips">
        {[
          [-0.75, "Cut fast"],
          [-0.5, "Cut"],
          [-0.25, "Slow cut"],
          [0, "Maintain"],
          [0.25, "Lean bulk"],
          [0.5, "Bulk"],
        ].map(([v, n]) => (
          <button
            key={n}
            type="button"
            className={"chip" + (p.rate_kg_week === v ? " on" : "")}
            onClick={() => set({ rate_kg_week: v as number })}
          >
            {n}
          </button>
        ))}
      </div>
      <Field label={`Protein · ${p.protein_per_kg} g per kg`}>
        <input
          type="range"
          min={1.2}
          max={2.6}
          step={0.1}
          value={p.protein_per_kg}
          onChange={(e) => set({ protein_per_kg: Number(e.target.value) })}
          aria-label="Protein per kg"
        />
      </Field>

      <section className="stats" style={{ ["--cols" as string]: 3 }}>
        <div>
          <span className="label">At rest</span>
          <span className="stat" style={{ fontSize: 28 }}>
            {t.bmr}
          </span>
          <span className="small">kcal</span>
        </div>
        <div>
          <span className="label">Maintain</span>
          <span className="stat" style={{ fontSize: 28 }}>
            {t.maintain}
          </span>
          <span className="small">kcal a day</span>
        </div>
        <div>
          <span className="label violet">Your target</span>
          <span className="stat" style={{ fontSize: 28, color: "var(--label)" }}>
            {t.target}
          </span>
          <span className="small">
            {t.target - t.maintain >= 0 ? "+" : ""}
            {t.target - t.maintain} kcal
          </span>
        </div>
      </section>
      <p className="num" style={{ margin: 0 }}>
        <b>{t.protein} g</b> protein · <b>{t.carbs} g</b> carbs · <b>{t.fat} g</b> fat ·{" "}
        <b>{(t.water / 1000).toFixed(2)} L</b> water
      </p>
      {t.floorHit && (
        <p className="err" style={{ margin: 0 }}>
          That pace would go below what your body burns at rest, so the target stops at {t.target}. Losing about
          0.5–0.75 kg a week keeps muscle better.
        </p>
      )}
      {p.rate_kg_week <= -0.75 && !t.floorHit && (
        <p className="small" style={{ margin: 0 }}>
          A fast cut: keep protein high and lifting heavy to hold on to muscle.
        </p>
      )}
      <div className="grid2">
        <Field label="Water goal (ml, empty = automatic)">
          <input
            className="input num"
            inputMode="numeric"
            value={p.water_goal_ml ?? ""}
            onChange={(e) => set({ water_goal_ml: e.target.value ? Number(e.target.value) : null })}
            placeholder={String(t.water)}
          />
        </Field>
        <Field label="Creatine a day (g)">
          <input
            className="input num"
            inputMode="decimal"
            value={p.creatine_goal_g}
            onChange={(e) => set({ creatine_goal_g: Number(e.target.value) || 0 })}
          />
        </Field>
      </div>
    </Sheet>
  );
}

export function Weight() {
  const weights = useWeights(120).data ?? [];
  const act = useBodyActions();
  const today = iso(new Date());
  const [kg, setKg] = useState("");
  const last = weights[weights.length - 1];
  const first = weights.find((w) => Date.parse(w.day) >= Date.now() - 30 * 864e5) ?? weights[0];
  const change = last && first && last.day !== first.day ? Math.round((last.kg - first.kg) * 10) / 10 : null;
  const min = Math.min(...weights.map((w) => w.kg)),
    max = Math.max(...weights.map((w) => w.kg));
  const W = 600,
    H = 120;
  const d = weights
    .map(
      (w, i) =>
        `${i ? "L" : "M"}${weights.length > 1 ? (i / (weights.length - 1)) * W : W / 2},${H - 10 - ((w.kg - min) / (max - min || 1)) * (H - 20)}`,
    )
    .join(" ");
  return (
    <section className="two">
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="sec-head">
          <h2 className="sec">Weight</h2>
          <span className="num small">
            {last ? `${last.kg.toFixed(1)} kg` : "—"}
            {change != null ? ` · ${change > 0 ? "+" : ""}${change} kg in 30 days` : ""}
          </span>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const v = Number(kg.replace(",", "."));
            if (v > 30) {
              await act.weigh(today, v);
              setKg("");
            }
          }}
          style={{ display: "flex", gap: 8 }}
        >
          <input
            className="input num"
            inputMode="decimal"
            placeholder="This morning, kg"
            value={kg}
            onChange={(e) => setKg(e.target.value)}
            aria-label="Weight in kg"
            style={{ maxWidth: 200 }}
          />
          <button className="btn dark" disabled={!kg}>
            Save
          </button>
        </form>
        {weights.length > 1 && (
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            height={H}
            role="img"
            aria-label={`Weight from ${first?.kg.toFixed(1)} to ${last?.kg.toFixed(1)} kg`}
          >
            <path d={d} fill="none" stroke="var(--violet)" strokeWidth={2} />
          </svg>
        )}
      </div>
      <div>
        <div className="sec-head">
          <h2 className="sec">Recent weigh-ins</h2>
        </div>
        {weights.length === 0 && <p className="empty">Weigh yourself in the morning, a few times a week.</p>}
        {[...weights]
          .reverse()
          .slice(0, 7)
          .map((w) => (
            <div key={w.day} className="row" style={{ padding: "10px 0" }}>
              <span>
                {new Date(w.day + "T00:00").toLocaleDateString("en-GB", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                })}
              </span>
              <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <b className="num">{w.kg.toFixed(1)} kg</b>
                <Confirm className="btn small" onConfirm={() => act.unweigh(w.day)}>
                  ×
                </Confirm>
              </span>
            </div>
          ))}
      </div>
    </section>
  );
}

export function MyFoods({ onClose }: { onClose: () => void }) {
  const foods = useFoods().data ?? [];
  const act = useBodyActions();
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"all" | "fav" | "est" | "mine">("all");
  const [edit, setEdit] = useState<Partial<Food> | null>(null);
  const list = foods.filter(
    (f) =>
      (!q ||
        q
          .toLowerCase()
          .split(/\s+/)
          .every((w) => f.name.toLowerCase().includes(w))) &&
      (only === "all" ||
        (only === "fav" && f.favorite) ||
        (only === "est" && f.estimate) ||
        (only === "mine" && f.source !== "starter")),
  );
  if (edit) return <FoodSheet food={edit} onClose={() => setEdit(null)} onSaved={() => setEdit(null)} />;
  return (
    <Sheet
      title="My foods"
      onClose={onClose}
      foot={
        <button
          type="button"
          className="btn dark"
          onClick={() => setEdit({ name: q, kcal: 0, protein: 0, carbs: 0, fat: 0, unit: "g", servings: [] })}
        >
          New food
        </button>
      }
    >
      <input
        className="input"
        placeholder={`Search ${foods.length} foods`}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search foods"
      />
      <div className="chips">
        {(
          [
            ["all", "All"],
            ["fav", "Favourites"],
            ["est", "Estimates to check"],
            ["mine", "Added by me"],
          ] as const
        ).map(([k, n]) => (
          <button key={k} type="button" className={"chip" + (only === k ? " on" : "")} onClick={() => setOnly(k)}>
            {n}
          </button>
        ))}
      </div>
      {list.length === 0 && <p className="small">Nothing here.</p>}
      {list.map((f) => (
        <div key={f.id} className="row" style={{ padding: "10px 0" }}>
          <button
            type="button"
            className="r-main"
            onClick={() => setEdit(f)}
            style={{ border: 0, background: "none", padding: 0, textAlign: "left" }}
          >
            <div className="r-title" style={{ fontSize: 14 }}>
              {f.name}
              {f.estimate && (
                <span className="label" style={{ marginLeft: 8 }}>
                  EST.
                </span>
              )}
              {f.recipe && (
                <span className="label" style={{ marginLeft: 8 }}>
                  RECIPE
                </span>
              )}
            </div>
            <div className="r-sub">
              {f.kcal} kcal · {f.protein} P · {f.carbs} C · {f.fat} F per 100 {f.unit}
              {f.servings.length ? ` · ${f.servings.map((s) => s.name).join(", ")}` : ""}
            </div>
          </button>
          <button
            type="button"
            aria-label={f.favorite ? "Remove from favourites" : "Add to favourites"}
            aria-pressed={f.favorite}
            onClick={() => act.favorite(f.id, !f.favorite)}
            style={{
              border: 0,
              background: "none",
              fontSize: 20,
              color: f.favorite ? "var(--violet)" : "var(--label)",
              padding: 6,
            }}
          >
            ★
          </button>
        </div>
      ))}
    </Sheet>
  );
}

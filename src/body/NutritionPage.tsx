import { useEffect, useState } from "react";
import { useCheckins } from "@/mind/api";
import { Link, useSearchParams } from "react-router-dom";
import { Confirm, Field, Seg, Sheet } from "@/components/Sheet";
import { iso } from "@/lib/money";
import { AddFood, Amount, MEALS } from "./AddFood";
import {
  useBodyActions,
  useDayBody,
  useFoodLog,
  useFoods,
  useProfile,
  useWeights,
  type Food,
  type LogRow,
} from "./api";
import { FoodSheet } from "./FoodSheet";
import { Icon } from "@/components/Icon";
import { amountLabel } from "./foods";
import { cardioName } from "./CardioSheet";
import { ACTIVITY, forGrams, sumLog, targets, type Profile } from "./model";

const shift = (d: string, n: number) => {
  const x = new Date(d + "T00:00:00");
  x.setDate(x.getDate() + n);
  return iso(x);
};

export { useBurned } from "./burned";
import { useBurned } from "./burned";

function Bar({ label, value, goal, unit }: { label: string; value: number; goal: number; unit: string }) {
  const pct = goal ? Math.min(100, (value / goal) * 100) : 0;
  const over = goal && value > goal * 1.05;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
        <b>{label}</b>
        <span className="num">
          {Math.round(value)} / {goal} {unit}
        </span>
      </div>
      <div className="bar" style={{ height: 8 }}>
        <i style={{ width: `${pct}%`, background: over ? "var(--danger)" : undefined }} />
      </div>
    </div>
  );
}

export function NutritionPage() {
  const [day, setDay] = useState(iso(new Date()));
  const today = iso(new Date());
  const profile = useProfile().data;
  const log = useFoodLog(day).data ?? [];
  const body = useDayBody(day).data;
  const t = profile ? targets(profile) : null;
  const eaten = sumLog(log);
  const burn = useBurned(day, profile?.weight_kg ?? null);
  const [adding, setAdding] = useState<LogRow["meal"] | "any" | null>(null);
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get("add")) {
      setAdding("any");
      setParams({}, { replace: true });
    }
  }, [params, setParams]);
  const [editing, setEditing] = useState<LogRow | null>(null);
  const [calc, setCalc] = useState(false);
  const [scan, setScan] = useState(false);
  const [foods, setFoods] = useState(false);
  const left = t ? t.target - eaten.kcal : 0;
  const dayName =
    day === today
      ? "Today"
      : day === shift(today, -1)
        ? "Yesterday"
        : new Date(day + "T00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });

  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Body</div>
          <h1 className="big">Nutrition</h1>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link to="/nutrition/recipes" className="btn">
            Recipes
          </Link>
          <button type="button" className="btn" onClick={() => setFoods(true)}>
            My foods
          </button>
          <button type="button" className="btn" onClick={() => setCalc(true)}>
            Calorie calculator
          </button>
          <button type="button" className="btn dark" onClick={() => setAdding("any")}>
            Add food
          </button>
          <button type="button" className="btn" onClick={() => setScan(true)}>
            <Icon name="camera" size={16} />
            Scan
          </button>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <button type="button" className="btn small" onClick={() => setDay(shift(day, -1))} aria-label="Day before">
          ←
        </button>
        <b style={{ minWidth: 150, textAlign: "center" }}>{dayName}</b>
        <button
          type="button"
          className="btn small"
          onClick={() => setDay(shift(day, 1))}
          disabled={day >= today}
          aria-label="Day after"
        >
          →
        </button>
        {day !== today && (
          <button type="button" className="btn small" onClick={() => setDay(today)}>
            Today
          </button>
        )}
      </div>

      {!t ? (
        <div
          className="card soft"
          style={{ display: "flex", flexDirection: "column", gap: 10, alignItems: "flex-start" }}
        >
          <b>Set your numbers first</b>
          <p style={{ margin: 0 }}>
            Your weight, height, age and how active you are give your daily calories to keep, lose or gain weight.
          </p>
          <button type="button" className="btn dark" onClick={() => setCalc(true)}>
            Open the calorie calculator
          </button>
        </div>
      ) : (
        <section className="stats stack" style={{ ["--cols" as string]: 3 }}>
          <div>
            <span className="label">{left >= 0 ? "Left today" : "Over today"}</span>
            <span className="stat xl" style={{ color: left < 0 ? "var(--danger)" : undefined }}>
              {Math.abs(Math.round(left)).toLocaleString("en-US")}
            </span>
            <span className="small">
              {Math.round(eaten.kcal)} eaten of {t.target} kcal ·{" "}
              {profile!.rate_kg_week < 0
                ? `losing ${-profile!.rate_kg_week} kg a week`
                : profile!.rate_kg_week > 0
                  ? `gaining ${profile!.rate_kg_week} kg a week`
                  : "keeping your weight"}
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Bar label="Protein" value={eaten.protein} goal={t.protein} unit="g" />
            <Bar label="Carbs" value={eaten.carbs} goal={t.carbs} unit="g" />
            <Bar label="Fat" value={eaten.fat} goal={t.fat} unit="g" />
          </div>
          <div>
            <span className="label">Burned training</span>
            <span className="stat">{burn.total}</span>
            <span className="small">
              {burn.cardio
                .map((c) => `${cardioName(c.kind)} ${c.kcal}`)
                .concat(burn.lift ? [`Weights ${burn.lift}`] : [])
                .join(" · ") || "Nothing logged"}{" "}
              ·{" "}
              <Link to="/training" style={{ textDecoration: "underline" }}>
                log cardio
              </Link>
            </span>
            <span className="small" style={{ color: "var(--label)" }}>
              Your activity level already counts usual training, so this isn't added to the target.
            </span>
          </div>
        </section>
      )}

      <WaterCreatine day={day} body={body} water={t?.water ?? 2500} creatineGoal={profile?.creatine_goal_g ?? 5} />

      <section className="two">
        {MEALS.map((m) => (
          <MealBlock
            key={m.id}
            meal={m}
            day={day}
            rows={log.filter((r) => r.meal === m.id)}
            onAdd={() => setAdding(m.id)}
            onEdit={setEditing}
          />
        ))}
      </section>

      <Weight />

      {adding && <AddFood day={day} meal={adding === "any" ? undefined : adding} onClose={() => setAdding(null)} />}
      {scan && <AddFood day={day} scan onClose={() => setScan(false)} />}
      {editing && <EditLog row={editing} onClose={() => setEditing(null)} />}
      {calc && profile && <Calculator profile={profile} onClose={() => setCalc(false)} />}
      {foods && <MyFoods onClose={() => setFoods(false)} />}
      <p className="small" style={{ color: "var(--label)" }}>
        Calorie numbers are estimates (Mifflin-St Jeor and standard activity values), usually within about 10%. Your
        weight over two or three weeks tells you whether to adjust.
      </p>
    </>
  );
}

function WaterCreatine({
  day,
  body,
  water,
  creatineGoal,
}: {
  day: string;
  body?: { water_ml: number; creatine_g: number };
  water: number;
  creatineGoal: number;
}) {
  const act = useBodyActions();
  const ml = body?.water_ml ?? 0;
  const cr = body?.creatine_g ?? 0;
  const glasses = Math.ceil(water / 250);
  return (
    <section className="two">
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="sec-head">
          <h2 className="sec">Water</h2>
          <span className="num small">
            {(ml / 1000).toFixed(2)} / {(water / 1000).toFixed(2)} L
          </span>
        </div>
        <div
          style={{ display: "flex", gap: 6, flexWrap: "wrap" }}
          aria-label={`${Math.floor(ml / 250)} of ${glasses} glasses`}
        >
          {Array.from({ length: glasses }).map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Glass ${i + 1}`}
              onClick={() => act.setDay(day, { water_ml: (i + 1) * 250 === ml ? i * 250 : (i + 1) * 250 })}
              style={{
                width: 28,
                height: 38,
                borderRadius: "4px 4px 8px 8px",
                border: "1.5px solid var(--violet)",
                background: (i + 1) * 250 <= ml ? "var(--lilac)" : "transparent",
                padding: 0,
              }}
            />
          ))}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className="btn small"
            onClick={() => act.setDay(day, { water_ml: Math.max(0, ml - 250) })}
          >
            − 250 ml
          </button>
          <button type="button" className="btn small dark" onClick={() => act.setDay(day, { water_ml: ml + 250 })}>
            + Glass
          </button>
          <button type="button" className="btn small" onClick={() => act.setDay(day, { water_ml: ml + 500 })}>
            + Bottle 0.5 L
          </button>
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="sec-head">
          <h2 className="sec">Creatine</h2>
          <span className="num small">
            {cr} / {creatineGoal} g
          </span>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className={"btn" + (cr >= creatineGoal ? " dark" : "")}
            onClick={() => act.setDay(day, { creatine_g: cr >= creatineGoal ? 0 : creatineGoal })}
            aria-pressed={cr >= creatineGoal}
          >
            {cr >= creatineGoal ? `Took ${creatineGoal} g ✓` : `Took my ${creatineGoal} g`}
          </button>
          <button
            type="button"
            className="btn small"
            onClick={() => act.setDay(day, { creatine_g: Math.max(0, cr - 1) })}
          >
            − 1 g
          </button>
          <button type="button" className="btn small" onClick={() => act.setDay(day, { creatine_g: cr + 1 })}>
            + 1 g
          </button>
        </div>
        <CreatineStreak />
      </div>
    </section>
  );
}

function CreatineStreak() {
  const rows = useCheckins(16).data ?? [];
  const days = Object.fromEntries(
    rows.map((d) => [d.day, Number((d as unknown as { creatine_g: number }).creatine_g ?? 0)]),
  );
  const last14 = Array.from({ length: 14 }, (_, i) => iso(new Date(Date.now() - (13 - i) * 864e5)));
  return (
    <div style={{ display: "flex", gap: 4 }} role="img" aria-label="Creatine, last 14 days">
      {last14.map((d) => (
        <span
          key={d}
          title={d}
          style={{
            flex: 1,
            height: 10,
            borderRadius: 3,
            background: (days[d] ?? 0) > 0 ? "var(--violet)" : "var(--hair)",
          }}
        />
      ))}
    </div>
  );
}

function EditLog({ row, onClose }: { row: LogRow; onClose: () => void }) {
  const act = useBodyActions();
  const foods = useFoods().data ?? [];
  const food = foods.find((f) => f.id === row.food_id);
  const [grams, setGrams] = useState(Number(row.grams));
  const [meal, setMeal] = useState(row.meal);
  const [kcal, setKcal] = useState(Number(row.kcal));
  const nut = food ? forGrams(food, grams) : { kcal, protein: row.protein, carbs: row.carbs, fat: row.fat };
  return (
    <Sheet
      title={row.name}
      onClose={onClose}
      foot={
        <>
          <Confirm
            onConfirm={async () => {
              await act.unlog(row.id);
              onClose();
            }}
          />
          <button
            type="button"
            className="btn dark"
            onClick={async () => {
              await act.updateLog(row.id, { grams, meal, ...nut });
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <Seg label="Meal" value={meal} onChange={setMeal} options={MEALS} />
      {food ? (
        <Amount item={{ food, grams }} n={nut.kcal} onGrams={setGrams} />
      ) : (
        <>
          <p className="small">This food was deleted from your library, so only the calories can change.</p>
          <Field label="Calories">
            <input
              className="input num"
              inputMode="numeric"
              value={kcal || ""}
              onChange={(e) => setKcal(Number(e.target.value) || 0)}
            />
          </Field>
        </>
      )}
      <p className="num">
        {nut.kcal} kcal · {nut.protein} g protein · {nut.carbs} g carbs · {nut.fat} g fat
      </p>
    </Sheet>
  );
}

/** One meal of the day: what's in it, its totals, and ways to fill it fast. */
function MealBlock({
  meal,
  day,
  rows,
  onAdd,
  onEdit,
}: {
  meal: (typeof MEALS)[number];
  day: string;
  rows: LogRow[];
  onAdd: () => void;
  onEdit: (r: LogRow) => void;
}) {
  const act = useBodyActions();
  const foods = useFoods().data ?? [];
  const yesterday = useFoodLog(shift(day, -1)).data ?? [];
  const before = yesterday.filter((r) => r.meal === meal.id);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [saved, setSaved] = useState(false);
  const s = sumLog(rows);
  const byId = Object.fromEntries(foods.map((f) => [f.id, f]));
  return (
    <div>
      <div className="sec-head">
        <h2 className="sec">{meal.name}</h2>
        <span className="num small">
          {Math.round(s.kcal)} kcal · {Math.round(s.protein)} P · {Math.round(s.carbs)} C · {Math.round(s.fat)} F
        </span>
      </div>
      {rows.map((r) => (
        <button key={r.id} type="button" className="row click" onClick={() => onEdit(r)}>
          <div className="r-main">
            <div className="r-title" style={{ fontSize: 14 }}>
              {r.name}
              {byId[r.food_id ?? ""]?.estimate && (
                <span className="label" style={{ marginLeft: 8 }}>
                  EST.
                </span>
              )}
            </div>
            <div className="r-sub">
              {byId[r.food_id ?? ""] ? amountLabel(byId[r.food_id!], Number(r.grams)) : `${r.grams} g`} · {r.protein} g
              protein
            </div>
          </div>
          <span className="num" style={{ fontWeight: 700 }}>
            {Math.round(r.kcal)}
          </span>
        </button>
      ))}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <button type="button" className="btn small" onClick={onAdd}>
          + Add to {meal.name.toLowerCase()}
        </button>
        {rows.length === 0 && before.length > 0 && (
          <button
            type="button"
            className="btn small"
            onClick={() =>
              act.logMany(
                before.map((r) => ({
                  day,
                  meal: r.meal,
                  food_id: r.food_id,
                  name: r.name,
                  grams: r.grams,
                  kcal: r.kcal,
                  protein: r.protein,
                  carbs: r.carbs,
                  fat: r.fat,
                })),
              )
            }
          >
            Same as yesterday · {Math.round(sumLog(before).kcal)} kcal
          </button>
        )}
        {rows.length > 1 && rows.every((r) => r.food_id) && !naming && (
          <button
            type="button"
            className="btn small"
            onClick={() => {
              setNaming(true);
              setSaved(false);
            }}
          >
            {saved ? "Saved as a meal" : "Save as meal"}
          </button>
        )}
      </div>
      {naming && (
        <form
          style={{ display: "flex", gap: 8, marginTop: 8 }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (!name.trim()) return;
            await act.saveMeal({
              name,
              items: rows.map((r) => ({ food_id: r.food_id, name: r.name, grams: Number(r.grams) })),
            });
            setNaming(false);
            setName("");
            setSaved(true);
          }}
        >
          <input
            className="input"
            autoFocus
            placeholder={`Usual ${meal.name.toLowerCase()}`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Meal name"
          />
          <button className="btn dark">Save</button>
          <button type="button" className="btn" onClick={() => setNaming(false)}>
            Cancel
          </button>
        </form>
      )}
    </div>
  );
}

/** The calorie system: move the sliders, see maintenance, the target for your pace, and macros. */
function Calculator({ profile, onClose }: { profile: Profile; onClose: () => void }) {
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
          <span className="stat" style={{ fontSize: 24 }}>
            {t.bmr}
          </span>
          <span className="small">kcal</span>
        </div>
        <div>
          <span className="label">Maintain</span>
          <span className="stat" style={{ fontSize: 24 }}>
            {t.maintain}
          </span>
          <span className="small">kcal a day</span>
        </div>
        <div>
          <span className="label violet">Your target</span>
          <span className="stat" style={{ fontSize: 24, color: "var(--violet-ink)" }}>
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

function Weight() {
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
            <path d={d} fill="none" stroke="#a996f7" strokeWidth={2} />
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

function MyFoods({ onClose }: { onClose: () => void }) {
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
              fontSize: 18,
              color: f.favorite ? "var(--violet)" : "rgba(255,255,255,0.3)",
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

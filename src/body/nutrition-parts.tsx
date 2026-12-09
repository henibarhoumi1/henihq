import { useState } from "react";
import { useCheckins } from "@/mind/api";
import { Confirm, Field, Seg, Sheet } from "@/components/Sheet";
import { iso } from "@/lib/money";
import { Amount, MEALS } from "./AddFood";
import { useBodyActions, useFoodLog, useFoods, type LogRow } from "./api";
import { amountLabel } from "./foods";
import { forGrams, sumLog } from "./model";
import { shift } from "./NutritionPage";

export function WaterCreatine({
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

export function CreatineStreak() {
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

export function EditLog({ row, onClose }: { row: LogRow; onClose: () => void }) {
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
export function MealBlock({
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

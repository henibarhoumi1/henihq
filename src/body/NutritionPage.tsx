import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { iso } from "@/lib/money";
import { AddFood, MEALS } from "./AddFood";
import { useDayBody, useFoodLog, useProfile, type LogRow } from "./api";
import { Icon } from "@/components/Icon";
import { cardioName } from "./CardioSheet";
import { sumLog, targets } from "./model";
import { useBurned } from "./burned";
import { WaterCreatine, EditLog, MealBlock } from "./nutrition-parts";
import { Calculator, Weight, MyFoods } from "./nutrition-tools";

export const shift = (d: string, n: number) => {
  const x = new Date(d + "T00:00:00");
  x.setDate(x.getDate() + n);
  return iso(x);
};

export { useBurned } from "./burned";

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
          <div className="label">Food</div>
          <h1 className="big">Nutrition</h1>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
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

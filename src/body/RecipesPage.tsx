import { useState } from "react";
import { Link } from "react-router-dom";
import { Seg, Sheet } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { Thumb } from "@/components/Thumb";
import { toast } from "@/components/Toast";
import { iso } from "@/lib/money";
import { MEALS, mealNow } from "./AddFood";
import { useBodyActions, useFoods, useRecipes, type Food } from "./api";
import { FoodSheet } from "./FoodSheet";
import { forAmount, recipeValues } from "./foods";

/** The dishes you cook: photo, ingredients, steps, the numbers per serving, and log a serving in one tap. */
export function RecipesPage() {
  const recipes = useRecipes().data;
  const [open, setOpen] = useState<Food | null>(null);
  const [edit, setEdit] = useState<Partial<Food> | null>(null);
  const [q, setQ] = useState("");
  const list = (recipes ?? []).filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <div className="head">
        <div className="t">
          <Link to="/nutrition" className="label" style={{ display: "flex", gap: 4, alignItems: "center" }}>
            <Icon name="back" size={14} />
            Nutrition
          </Link>
          <h1 className="big">Recipes</h1>
        </div>
        <button
          type="button"
          className="btn dark"
          onClick={() =>
            setEdit({ name: "", kcal: 0, protein: 0, carbs: 0, fat: 0, unit: "g", servings: [], recipe: [] })
          }
        >
          <Icon name="plus" size={16} />
          New recipe
        </button>
      </div>
      <div className="search-field">
        <Icon name="search" size={16} />
        <input
          placeholder="Find a recipe"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Find a recipe"
        />
      </div>
      {recipes === undefined ? (
        <div className="cardgrid">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton" style={{ height: 220 }} />
          ))}
        </div>
      ) : (
        <div className="cardgrid">
          {list.map((r) => {
            const per = perServing(r);
            return (
              <button key={r.id} type="button" className="recipe-card" onClick={() => setOpen(r)}>
                {r.photo ? (
                  <img src={r.photo} alt="" loading="lazy" />
                ) : (
                  <div className="recipe-ph">
                    <Thumb name={r.name} size={56} />
                  </div>
                )}
                <div style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 4 }}>
                  <b style={{ fontSize: 16 }}>{r.name}</b>
                  <span className="small">
                    {per.kcal} kcal · {per.protein} g protein {r.makes ? "a serving" : "the whole dish"}
                    {r.minutes ? ` · ${r.minutes} min` : ""}
                  </span>
                </div>
              </button>
            );
          })}
          {list.length === 0 && (
            <div className="panel">
              <b>No recipes yet</b>
              <p style={{ margin: 0 }}>
                Add the Lewi omelet: its ingredients, how many servings it makes and how you cook it. The calories work
                themselves out.
              </p>
            </div>
          )}
        </div>
      )}
      {open && (
        <RecipeView
          r={open}
          onClose={() => setOpen(null)}
          onEdit={() => {
            setEdit(open);
            setOpen(null);
          }}
        />
      )}
      {edit && <FoodSheet food={edit} asRecipe onClose={() => setEdit(null)} onSaved={() => setEdit(null)} />}
    </>
  );
}

function perServing(r: Food) {
  const s =
    r.servings.find((x) => x.name === "1 serving") ??
    r.servings.find((x) => x.name === "Whole recipe") ??
    r.servings[0];
  return forAmount(r, s?.g ?? 100);
}

function RecipeView({ r, onClose, onEdit }: { r: Food; onClose: () => void; onEdit: () => void }) {
  const foods = useFoods().data ?? [];
  const act = useBodyActions();
  const makes = r.makes || 1;
  const [servings, setServings] = useState(makes);
  const [meal, setMeal] = useState(mealNow());
  const k = servings / makes;
  const total = recipeValues(r.recipe ?? [], foods);
  const one =
    r.servings.find((x) => x.name === "1 serving")?.g ??
    (r.servings.find((x) => x.name === "Whole recipe")?.g ?? total.weight) / makes;
  const steps = (r.steps ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  async function log() {
    const n = forAmount(r, one);
    await act.log({ day: iso(new Date()), meal, food_id: r.id, name: r.name, grams: Math.round(one), ...n });
    toast(`Logged 1 serving to ${MEALS.find((m) => m.id === meal)?.name.toLowerCase()}`);
  }
  return (
    <Sheet
      title={r.name}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn" onClick={onEdit}>
            <Icon name="edit" size={15} />
            Edit
          </button>
          <button type="button" className="btn dark" onClick={log}>
            Log 1 serving
          </button>
        </>
      }
    >
      {r.photo && (
        <img src={r.photo} alt="" style={{ width: "100%", borderRadius: 18, maxHeight: 280, objectFit: "cover" }} />
      )}
      <div className="stats" style={{ ["--cols" as string]: 3 }}>
        <div>
          <span className="label">A serving</span>
          <span className="stat" style={{ fontSize: 22 }}>
            {forAmount(r, one).kcal}
          </span>
          <span className="small">kcal</span>
        </div>
        <div>
          <span className="label">Protein</span>
          <span className="stat" style={{ fontSize: 22 }}>
            {forAmount(r, one).protein}
          </span>
          <span className="small">g a serving</span>
        </div>
        <div>
          <span className="label">Time</span>
          <span className="stat" style={{ fontSize: 22 }}>
            {r.minutes ?? "—"}
          </span>
          <span className="small">minutes</span>
        </div>
      </div>
      <Seg label="Meal" value={meal} onChange={setMeal} options={MEALS} />
      <div className="pill-head">
        <h2>Ingredients</h2>
        <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button
            type="button"
            className="icon-btn sm"
            onClick={() => setServings(Math.max(1, servings - 1))}
            aria-label="Fewer servings"
          >
            <Icon name="minus" size={14} />
          </button>
          <b className="num">
            {servings} serving{servings === 1 ? "" : "s"}
          </b>
          <button
            type="button"
            className="icon-btn sm"
            onClick={() => setServings(servings + 1)}
            aria-label="More servings"
          >
            <Icon name="plus" size={14} />
          </button>
        </span>
      </div>
      {(r.recipe ?? []).map((it, i) => (
        <div key={i} className="kv">
          <span>{it.name}</span>
          <b className="num">
            {Math.round(it.grams * k)} {foods.find((f) => f.id === it.food_id)?.unit ?? "g"}
          </b>
        </div>
      ))}
      {steps.length > 0 && (
        <>
          <h2 className="sec" style={{ marginTop: 8 }}>
            Method
          </h2>
          <ol className="steps">
            {steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </>
      )}
      {r.estimate && <p className="small">Some ingredients are estimates; the numbers are close, not exact.</p>}
    </Sheet>
  );
}

import { useMemo, useState } from "react";
import { Confirm, Field, Seg, Sheet } from "@/components/Sheet";
import { IconPicker } from "@/components/Thumb";
import { useBodyActions, useFoods, type Food } from "./api";
import { forAmount, normName, per100FromServing, recipeValues, similar, type Ingredient, type Serving } from "./foods";

const num = (s: string) => Number(s.replace(",", ".")) || 0;
const r1 = (x: number) => Math.round(x * 10) / 10;

/**
 * Create or change a food. Numbers go in per 100 g, or for one portion (worked back to per 100 g);
 * a dish can instead be built from its ingredients, and the numbers follow them.
 */
export function FoodSheet({
  food,
  onClose,
  onSaved,
  asRecipe = false,
}: {
  food: Partial<Food>;
  onClose: () => void;
  onSaved?: (f: Food) => void;
  asRecipe?: boolean;
}) {
  const foods = useFoods().data ?? [];
  const act = useBodyActions();
  const [f, setF] = useState<Partial<Food>>({ unit: "g", servings: [], ...food, name: food.name ?? "" });
  const [mode, setMode] = useState<"per100" | "serving" | "recipe">(
    food.recipe?.length || asRecipe ? "recipe" : "per100",
  );
  const [portion, setPortion] = useState({
    kcal: "",
    protein: "",
    carbs: "",
    fat: "",
    g: String(food.servings?.[0]?.g ?? ""),
  });
  const [ings, setIngs] = useState<Ingredient[]>(food.recipe ?? []);
  const [cooked, setCooked] = useState("");
  const [pick, setPick] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const u = f.unit === "ml" ? "ml" : "g";
  const twin = f.name ? similar(f.name, foods, f.id) : null;
  const rec = useMemo(() => recipeValues(ings, foods, num(cooked) || null), [ings, foods, cooked]);

  // What will be saved, per 100 g.
  const values =
    mode === "recipe"
      ? rec.per100
      : mode === "serving"
        ? per100FromServing(
            {
              kcal: num(portion.kcal),
              protein: num(portion.protein),
              carbs: num(portion.carbs),
              fat: num(portion.fat),
            },
            num(portion.g),
          )
        : { kcal: f.kcal ?? 0, protein: f.protein ?? 0, carbs: f.carbs ?? 0, fat: f.fat ?? 0 };

  const servings = f.servings ?? [];
  const setServings = (s: Serving[]) => setF({ ...f, servings: s });

  async function save(copy = false) {
    if (!f.name?.trim()) return setErr("Give it a name.");
    if (mode === "serving" && !(num(portion.g) > 0)) return setErr(`Say how many ${u} that portion weighs.`);
    if (mode === "recipe" && !ings.length) return setErr("Add at least one ingredient.");
    setBusy(true);
    setErr("");
    try {
      let sv = servings;
      if (mode === "serving" && !sv.some((s) => s.g === num(portion.g)))
        sv = [{ name: "1 portion", g: num(portion.g) }, ...sv];
      if (mode === "recipe" && rec.weight > 0) {
        const makes = Number(f.makes) || 0;
        sv = sv.filter((s) => s.name !== "1 serving" && s.name !== "Whole recipe");
        sv = [
          ...(makes > 1 ? [{ name: "1 serving", g: Math.round(rec.weight / makes) }] : []),
          { name: "Whole recipe", g: Math.round(rec.weight) },
          ...sv,
        ];
      }
      const out = await act.saveFood({
        ...f,
        ...values,
        servings: sv,
        id: copy ? undefined : f.id,
        name: copy ? `${f.name} (copy)` : f.name,
        recipe: mode === "recipe" ? ings : null,
        source: copy || f.source === "starter" || !f.source ? "mine" : f.source,
      });
      onSaved ? onSaved(out) : onClose();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  const matches = pick.trim()
    ? foods.filter((x) => x.id !== f.id && x.name.toLowerCase().includes(pick.toLowerCase())).slice(0, 6)
    : [];

  return (
    <Sheet
      title={f.id ? "Edit food" : "New food"}
      onClose={onClose}
      foot={
        <>
          {f.id && (
            <Confirm
              onConfirm={async () => {
                await act.removeFood(f.id!);
                onClose();
              }}
            />
          )}
          {f.id && (
            <button type="button" className="btn" disabled={busy} onClick={() => save(true)}>
              Duplicate
            </button>
          )}
          <button type="button" className="btn dark" disabled={busy || !f.name?.trim()} onClick={() => save()}>
            Save
          </button>
        </>
      }
    >
      <Field label="Name">
        <input
          className="input"
          value={f.name ?? ""}
          onChange={(e) => setF({ ...f, name: e.target.value })}
          placeholder="Lewi omelet"
        />
      </Field>
      {twin && (
        <p className="small" role="status">
          You already have <b>{twin.name}</b>. Saving another with nearly the same name makes two of the same food
          {normSame(twin.name, f.name ?? "") ? "; the library won't allow the exact same name" : ""}.
        </p>
      )}

      <Seg
        label="Measured in"
        value={u}
        onChange={(v) => setF({ ...f, unit: v })}
        options={[
          { id: "g", name: "Grams" },
          { id: "ml", name: "Millilitres" },
        ]}
      />
      <Seg
        label="Numbers"
        value={mode}
        onChange={setMode}
        options={[
          { id: "per100", name: `Per 100 ${u}` },
          { id: "serving", name: "Per portion" },
          { id: "recipe", name: "Recipe" },
        ]}
      />

      {mode === "per100" && (
        <div className="grid2">
          {(["kcal", "protein", "carbs", "fat"] as const).map((k) => (
            <Field key={k} label={k === "kcal" ? "Calories" : `${k[0].toUpperCase() + k.slice(1)} (g)`}>
              <input
                className="input num"
                inputMode="decimal"
                value={f[k] ?? ""}
                onChange={(e) => setF({ ...f, [k]: num(e.target.value) })}
              />
            </Field>
          ))}
        </div>
      )}

      {mode === "serving" && (
        <>
          <Field label={`The portion weighs (${u})`}>
            <input
              className="input num"
              inputMode="decimal"
              value={portion.g}
              onChange={(e) => setPortion({ ...portion, g: e.target.value })}
              placeholder="On the label, or weigh it once"
            />
          </Field>
          <div className="grid2">
            {(["kcal", "protein", "carbs", "fat"] as const).map((k) => (
              <Field key={k} label={k === "kcal" ? "Calories" : `${k[0].toUpperCase() + k.slice(1)} (g)`}>
                <input
                  className="input num"
                  inputMode="decimal"
                  value={portion[k]}
                  onChange={(e) => setPortion({ ...portion, [k]: e.target.value })}
                />
              </Field>
            ))}
          </div>
          <p className="small num">
            = {values.kcal} kcal · {values.protein} P · {values.carbs} C · {values.fat} F per 100 {u}
          </p>
        </>
      )}

      {mode === "recipe" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {ings.map((it, i) => {
            const src = foods.find((x) => x.id === it.food_id);
            return (
              <div key={i} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: 14 }}>
                  {it.name}
                  {!src && (
                    <span className="small" style={{ color: "var(--danger)" }}>
                      {" "}
                      · not in your foods any more
                    </span>
                  )}
                </span>
                <input
                  className="input num"
                  inputMode="decimal"
                  value={it.grams || ""}
                  onChange={(e) => setIngs(ings.map((x, j) => (j === i ? { ...x, grams: num(e.target.value) } : x)))}
                  style={{ width: 76, minHeight: 34, padding: "4px 8px" }}
                  aria-label={`${it.name} in ${src?.unit ?? "g"}`}
                />
                <span className="small" style={{ width: 52 }}>
                  {src ? forAmount(src, it.grams).kcal : 0} kcal
                </span>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => setIngs(ings.filter((_, j) => j !== i))}
                  aria-label={`Remove ${it.name}`}
                >
                  ×
                </button>
              </div>
            );
          })}
          <input
            className="input"
            placeholder="Add an ingredient: eggs, cheese, oil…"
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            aria-label="Find an ingredient"
          />
          {matches.length > 0 && (
            <div className="chips">
              {matches.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="chip"
                  onClick={() => {
                    setIngs([...ings, { food_id: m.id, name: m.name, grams: m.servings[0]?.g ?? 100 }]);
                    setPick("");
                  }}
                >
                  + {m.name}
                </button>
              ))}
            </div>
          )}
          <Field label={`Weight after cooking (${u}), if you know it`}>
            <input
              className="input num"
              inputMode="decimal"
              value={cooked}
              onChange={(e) => setCooked(e.target.value)}
              placeholder={`Raw total ${Math.round(ings.reduce((t, x) => t + x.grams, 0))} ${u}`}
            />
          </Field>
          <p className="small num">
            Whole dish {rec.totals.kcal} kcal · {rec.totals.protein} g protein, {Math.round(rec.weight)} {u} →{" "}
            {rec.per100.kcal} kcal per 100 {u}
            {Number(f.makes) > 1
              ? ` · one serving ${Math.round(rec.totals.kcal / Number(f.makes))} kcal, ${Math.round((rec.totals.protein / Number(f.makes)) * 10) / 10} g protein`
              : ""}
          </p>
          <div className="grid2">
            <Field label="Makes (servings)">
              <input
                className="input num"
                inputMode="numeric"
                value={f.makes ?? ""}
                onChange={(e) => setF({ ...f, makes: Number(e.target.value) || null })}
              />
            </Field>
            <Field label="Time (minutes)">
              <input
                className="input num"
                inputMode="numeric"
                value={f.minutes ?? ""}
                onChange={(e) => setF({ ...f, minutes: Number(e.target.value) || null })}
              />
            </Field>
          </div>
          <Field label="How you make it (one step per line)">
            <textarea
              className="input"
              rows={6}
              value={f.steps ?? ""}
              onChange={(e) => setF({ ...f, steps: e.target.value })}
              placeholder={"Beat the eggs with salt\nCook the salami 2 minutes\nPour, cover, 4 minutes on low"}
            />
          </Field>
          <IconPicker
            value={f.photo ?? ""}
            name={f.name ?? ""}
            onChange={(photo) => setF({ ...f, photo })}
            label="Photo"
            photo
          />
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <b style={{ fontSize: 14 }}>Portions</b>
        {servings.length === 0 && (
          <p className="small" style={{ margin: 0 }}>
            Add the ways you usually have it: 1 can, 1 slice, regular plate. Each is one tap when you log.
          </p>
        )}
        {servings.map((s, i) => (
          <div key={i} style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input
              className="input"
              value={s.name}
              onChange={(e) => setServings(servings.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
              aria-label="Portion name"
              style={{ flex: 1, minWidth: 0 }}
            />
            <input
              className="input num"
              inputMode="decimal"
              value={s.g || ""}
              onChange={(e) => setServings(servings.map((x, j) => (j === i ? { ...x, g: num(e.target.value) } : x)))}
              aria-label={`Portion in ${u}`}
              style={{ width: 70 }}
            />
            <span className="small" style={{ width: 64, lineHeight: 1.2 }}>
              {u}
              <br />
              {forAmount(values, s.g).kcal} kcal
            </span>
            <button
              type="button"
              className="btn small"
              onClick={() => setServings(servings.filter((_, j) => j !== i))}
              aria-label={`Remove ${s.name}`}
            >
              ×
            </button>
          </div>
        ))}
        <div>
          <button
            type="button"
            className="btn small"
            onClick={() => setServings([...servings, { name: servings.length ? "Large" : "1 portion", g: 0 }])}
          >
            + Portion
          </button>
        </div>
      </div>

      <label style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 14 }}>
        <input type="checkbox" checked={!!f.favorite} onChange={(e) => setF({ ...f, favorite: e.target.checked })} />{" "}
        Favourite
      </label>
      <label style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 14 }}>
        <input type="checkbox" checked={!!f.estimate} onChange={(e) => setF({ ...f, estimate: e.target.checked })} />{" "}
        These numbers are an estimate
      </label>
      <Field label="Note">
        <textarea
          className="input"
          rows={2}
          value={f.note ?? ""}
          onChange={(e) => setF({ ...f, note: e.target.value })}
          placeholder="What's in it, where it's from"
        />
      </Field>
      <p className="small num" style={{ color: "var(--label)" }}>
        Saves as {r1(values.kcal)} kcal · {r1(values.protein)} P · {r1(values.carbs)} C · {r1(values.fat)} F per 100 {u}
      </p>
      {err && <p className="err">{err}</p>}
    </Sheet>
  );
}

const normSame = (a: string, b: string) => normName(a) === normName(b);

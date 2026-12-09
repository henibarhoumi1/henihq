import { useMemo, useState } from "react";
import { Confirm, Field, Seg, Sheet } from "@/components/Sheet";
import { useBodyActions, useFoods, useMeals, useRecentFoods, type Food, type LogRow, type Meal } from "./api";
import { amountLabel, defaultGrams, forAmount, total } from "./foods";
import { FoodSheet } from "./FoodSheet";

type MealId = LogRow["meal"];
export const MEALS: { id: MealId; name: string }[] = [{ id: "breakfast", name: "Breakfast" }, { id: "lunch", name: "Lunch" }, { id: "dinner", name: "Dinner" }, { id: "snack", name: "Snacks" }];
export function mealNow(): MealId { const h = new Date().getHours(); return h < 11 ? "breakfast" : h < 16 ? "lunch" : h < 21 ? "dinner" : "snack"; }

interface Item { key: string; food: Food; grams: number }
const keyOf = () => Math.random().toString(36).slice(2);

/**
 * Add to a meal: pick from recent, favourites, saved meals or your whole library; each tap puts a food in
 * the meal with its usual portion; change amounts, see the totals, add them all at once.
 */
export function AddFood({ day, meal: startMeal, onClose }: { day: string; meal?: MealId; onClose: () => void }) {
  const foods = useFoods().data ?? [];
  const meals = useMeals().data ?? [];
  const recent = useRecentFoods().data ?? [];
  const act = useBodyActions();
  const [meal, setMeal] = useState<MealId>(startMeal ?? mealNow());
  const [tab, setTab] = useState<"recent" | "fav" | "meals" | "all">("recent");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [newFood, setNewFood] = useState<Partial<Food> | null>(null);
  const [online, setOnline] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mealName, setMealName] = useState("");
  const [err, setErr] = useState("");
  const byId = useMemo(() => Object.fromEntries(foods.map((f) => [f.id, f])), [foods]);

  const shown: { food: Food; grams?: number }[] = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s) return foods.filter((f) => s.split(/\s+/).every((w) => f.name.toLowerCase().includes(w))).map((food) => ({ food }));
    if (tab === "recent") {
      const r = recent.map((x) => byId[x.food_id] && { food: byId[x.food_id], grams: x.grams }).filter(Boolean) as { food: Food; grams: number }[];
      return r.length ? r : foods.filter((f) => f.favorite).map((food) => ({ food }));
    }
    if (tab === "fav") return foods.filter((f) => f.favorite).map((food) => ({ food }));
    return foods.map((food) => ({ food }));
  }, [q, tab, foods, recent, byId]);

  function add(food: Food, grams?: number) {
    setItems((cur) => {
      const i = cur.findIndex((x) => x.food.id === food.id);
      if (i >= 0) { const g = cur[i].grams + (food.servings[0]?.g ?? 100); return cur.map((x, j) => (j === i ? { ...x, grams: g } : x)); }
      return [...cur, { key: keyOf(), food, grams: grams ?? defaultGrams(food) }];
    });
  }
  function addMeal(m: Meal) {
    const its = m.items.map((it) => byId[it.food_id ?? ""] && { key: keyOf(), food: byId[it.food_id!], grams: it.grams }).filter(Boolean) as Item[];
    setItems((cur) => [...cur, ...its]);
  }
  const rows = items.map((x) => forAmount(x.food, x.grams));
  const sum = total(rows);

  async function commit() {
    await act.logMany(items.map((x, i) => ({ day, meal, food_id: x.food.id, name: x.food.name, grams: x.grams, ...rows[i] })));
    onClose();
  }
  async function saveMeal() {
    if (!mealName.trim()) return setErr("Name the meal.");
    await act.saveMeal({ name: mealName, items: items.map((x) => ({ food_id: x.food.id, name: x.food.name, grams: x.grams })) });
    setSaving(false); setMealName(""); setTab("meals");
  }

  if (newFood) return <FoodSheet food={newFood} onClose={() => setNewFood(null)} onSaved={(f) => { setNewFood(null); add(f); }} />;
  if (online) return <FindOnline onClose={() => setOnline(false)} onFound={(f) => { setOnline(false); add(f); }} />;

  return (
    <Sheet title={`Add to ${MEALS.find((m) => m.id === meal)!.name.toLowerCase()}`} onClose={onClose}
      foot={items.length ? <>
        <button type="button" className="btn" onClick={() => setSaving(true)}>Save as meal</button>
        <button type="button" className="btn dark" onClick={commit}>Add {items.length} · {sum.kcal} kcal</button>
      </> : <button type="button" className="btn" onClick={onClose}>Close</button>}>
      <Seg label="Meal" value={meal} onChange={setMeal} options={MEALS} />
      <input className="input" placeholder={`Search ${foods.length} foods`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search your foods" />
      {!q && (
        <div className="chips">
          {([["recent", "Recent"], ["fav", "Favourites"], ["meals", `Meals · ${meals.length}`], ["all", "All"]] as const).map(([k, n]) => <button key={k} type="button" className={"chip" + (tab === k ? " on" : "")} onClick={() => setTab(k)}>{n}</button>)}
        </div>
      )}

      <div style={{ flex: "none", minHeight: 150, maxHeight: items.length ? "34vh" : "52vh", overflowY: "auto", margin: "0 -4px", padding: "0 4px" }}>
        {!q && tab === "meals" ? (
          <>
            {meals.length === 0 && <p className="small" style={{ padding: "10px 0" }}>No saved meals yet. Put foods together below, then "Save as meal" to add them again with one tap.</p>}
            {meals.map((m) => {
              const t = total(m.items.map((it) => byId[it.food_id ?? ""] ? forAmount(byId[it.food_id!], it.grams) : { kcal: 0, protein: 0, carbs: 0, fat: 0 }));
              return (
                <div key={m.id} className="row" style={{ padding: "11px 0" }}>
                  <button type="button" className="r-main" onClick={() => addMeal(m)} style={{ border: 0, background: "none", padding: 0, textAlign: "left" }}>
                    <div className="r-title" style={{ fontSize: 14 }}>{m.name}</div>
                    <div className="r-sub">{m.items.map((it) => it.name).join(", ")} · {t.kcal} kcal · {t.protein} g protein</div>
                  </button>
                  <Confirm className="btn small" ask="Delete?" onConfirm={() => act.removeMeal(m.id)}>×</Confirm>
                </div>
              );
            })}
          </>
        ) : (
          <>
            {shown.length === 0 && <p className="small" style={{ padding: "10px 0" }}>{q ? `Nothing called "${q}". Create it, or look it up online.` : tab === "fav" ? "Tap the star on a food to keep it here." : "Foods you add show up here."}</p>}
            {shown.map(({ food: f, grams }) => {
              const g = grams ?? defaultGrams(f);
              const n = forAmount(f, g);
              const inMeal = items.some((x) => x.food.id === f.id);
              return (
                <div key={f.id} className="row" style={{ padding: "10px 0" }}>
                  <button type="button" className="r-main" onClick={() => add(f, grams)} style={{ border: 0, background: "none", padding: 0, textAlign: "left" }} aria-label={`Add ${f.name}`}>
                    <div className="r-title" style={{ fontSize: 14 }}>{f.name}{f.estimate && <span className="label" style={{ marginLeft: 8 }}>EST.</span>}</div>
                    <div className="r-sub">{amountLabel(f, g)} · {n.kcal} kcal · {n.protein} g protein</div>
                  </button>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <button type="button" aria-label={f.favorite ? "Remove from favourites" : "Add to favourites"} aria-pressed={f.favorite} onClick={() => act.favorite(f.id, !f.favorite)}
                      style={{ border: 0, background: "none", fontSize: 18, color: f.favorite ? "var(--violet)" : "rgba(255,255,255,0.3)", padding: 6 }}>★</button>
                    <button type="button" className={"btn small" + (inMeal ? " dark" : "")} onClick={() => add(f, grams)}>{inMeal ? "+1" : "Add"}</button>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="btn small" onClick={() => setNewFood({ name: q, kcal: 0, protein: 0, carbs: 0, fat: 0, unit: "g", servings: [] })}>+ New food{q ? ` "${q}"` : ""}</button>
        <button type="button" className="btn small" onClick={() => setOnline(true)}>Scan a barcode or search online</button>
      </div>

      {items.length > 0 && (
        <div style={{ borderTop: "1px solid var(--line)", paddingTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <b>In this meal</b>
            <span className="num small"><b>{sum.kcal} kcal</b> · {sum.protein} P · {sum.carbs} C · {sum.fat} F</span>
          </div>
          {items.map((x, i) => <Amount key={x.key} item={x} n={rows[i].kcal} onGrams={(grams) => setItems(items.map((y) => (y.key === x.key ? { ...y, grams } : y)))} onRemove={() => setItems(items.filter((y) => y.key !== x.key))} />)}
          {saving && (
            <form onSubmit={(e) => { e.preventDefault(); void saveMeal(); }} style={{ display: "flex", gap: 8 }}>
              <input className="input" autoFocus placeholder="Usual breakfast" value={mealName} onChange={(e) => setMealName(e.target.value)} aria-label="Meal name" />
              <button className="btn dark">Save</button>
            </form>
          )}
          {err && <p className="err">{err}</p>}
        </div>
      )}
    </Sheet>
  );
}

/** One food in the meal: its portions as chips, a − / + by half portions, or exact grams. */
export function Amount({ item, n, onGrams, onRemove }: { item: { food: Food; grams: number }; n: number; onGrams: (g: number) => void; onRemove?: () => void }) {
  const f = item.food;
  const step = f.servings[0]?.g ?? (f.unit === "ml" ? 50 : 25);
  const unit = f.unit === "ml" ? "ml" : "g";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingBottom: 10, borderBottom: "1px solid var(--hair)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
        <span style={{ fontSize: 14, fontWeight: 700, minWidth: 0 }}>{f.name}</span>
        <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <span className="num small">{n} kcal</span>
          {onRemove && <button type="button" className="btn small" onClick={onRemove} aria-label={`Remove ${f.name}`}>×</button>}
        </span>
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" className="btn small" onClick={() => onGrams(Math.max(step / 2, item.grams - step / 2))} aria-label="Less">−</button>
        <input className="input num" inputMode="decimal" value={item.grams} onChange={(e) => onGrams(Number(e.target.value.replace(",", ".")) || 0)} style={{ width: 80, minHeight: 34, padding: "4px 8px" }} aria-label={`Amount of ${f.name} in ${unit}`} />
        <span className="small">{unit}</span>
        <button type="button" className="btn small" onClick={() => onGrams(item.grams + step / 2)} aria-label="More">+</button>
        {!f.servings.some((s) => s.g === item.grams) && <span className="small" style={{ color: "var(--label)" }}>{amountLabel(f, item.grams)}</span>}
      </div>
      {f.servings.length > 0 && <div className="chips">{f.servings.map((s) => <button key={s.name} type="button" className={"chip" + (item.grams === s.g ? " on" : "")} onClick={() => onGrams(s.g)}>{s.name}</button>)}</div>}
    </div>
  );
}

interface OffProduct { code: string; product_name?: string; brands?: string; serving_quantity?: number; nutriments?: Record<string, number> }
function fromOff(p: OffProduct): Partial<Food> | null {
  const k = p.nutriments?.["energy-kcal_100g"] ?? (p.nutriments?.["energy_100g"] ? p.nutriments["energy_100g"] / 4.184 : undefined);
  if (k == null || !p.product_name) return null;
  return { name: [p.product_name, p.brands?.split(",")[0]].filter(Boolean).join(" · ").slice(0, 160), kcal: Math.round(k * 10) / 10,
    protein: p.nutriments?.proteins_100g ?? 0, carbs: p.nutriments?.carbohydrates_100g ?? 0, fat: p.nutriments?.fat_100g ?? 0, unit: "g",
    servings: p.serving_quantity && Number(p.serving_quantity) > 0 ? [{ name: "1 serving", g: Number(p.serving_quantity) }] : [],
    barcode: /^[0-9]{6,14}$/.test(p.code) ? p.code : null, source: "openfoodfacts" };
}

/** Packaged things: read the barcode or search Open Food Facts; the food is saved to your library. */
function FindOnline({ onClose, onFound }: { onClose: () => void; onFound: (f: Food) => void }) {
  const foods = useFoods().data ?? [];
  const [q, setQ] = useState("");
  const [code, setCode] = useState("");
  const [list, setList] = useState<Partial<Food>[]>([]);
  const [busy, setBusy] = useState("");
  const [edit, setEdit] = useState<Partial<Food> | null>(null);
  async function search() {
    setBusy("Searching…");
    try {
      const j = await (await fetch(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&json=1&page_size=20&fields=code,product_name,brands,nutriments,serving_quantity`)).json();
      setList((j.products as OffProduct[]).map(fromOff).filter(Boolean) as Partial<Food>[]); setBusy("");
    } catch { setBusy("Open Food Facts didn't answer. Create the food yourself from the label."); }
  }
  async function lookup(c: string) {
    const clean = c.replace(/\D/g, ""); if (!clean) return;
    const mine = foods.find((f) => f.barcode === clean);
    if (mine) return onFound(mine);
    setBusy("Looking it up…");
    try {
      const j = await (await fetch(`https://world.openfoodfacts.org/api/v2/product/${clean}.json?fields=code,product_name,brands,nutriments,serving_quantity`)).json();
      const f = j.product ? fromOff({ ...j.product, code: clean }) : null;
      if (f) { setBusy(""); setEdit(f); } else setBusy("Not in the database. Create it yourself with the numbers on the label.");
    } catch { setBusy("Couldn't look it up. Try again, or create it yourself."); }
  }
  async function scan(file: File | undefined) {
    if (!file) return;
    const D = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (b: ImageBitmap) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
    if (!D) return setBusy("This browser can't read barcodes from photos. Type the numbers under the bars.");
    try {
      const found = await new D({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] }).detect(await createImageBitmap(file));
      if (found[0]) { setCode(found[0].rawValue); void lookup(found[0].rawValue); } else setBusy("No barcode found in that photo. Get closer, or type the numbers.");
    } catch { setBusy("Couldn't read it. Type the numbers instead."); }
  }
  if (edit) return <FoodSheet food={edit} onClose={() => setEdit(null)} onSaved={onFound} />;
  return (
    <Sheet title="Scan or search online" onClose={onClose}>
      <label className="btn dark" style={{ cursor: "pointer" }}>Photo of the barcode<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => scan(e.target.files?.[0])} /></label>
      <form onSubmit={(e) => { e.preventDefault(); void lookup(code); }} style={{ display: "flex", gap: 8 }}>
        <input className="input num" inputMode="numeric" placeholder="Or type the barcode numbers" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Barcode" />
        <button className="btn" disabled={!code}>Look up</button>
      </form>
      <Field label="Search Open Food Facts">
        <form onSubmit={(e) => { e.preventDefault(); void search(); }} style={{ display: "flex", gap: 8 }}>
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Brand and product" aria-label="Search online" />
          <button className="btn" disabled={!q.trim()}>Search</button>
        </form>
      </Field>
      {busy && <p className="small" role="status">{busy}</p>}
      {list.map((f, i) => (
        <button key={i} type="button" className="row click" onClick={() => setEdit(f)}>
          <div className="r-main"><div className="r-title" style={{ fontSize: 14 }}>{f.name}</div><div className="r-sub">{f.kcal} kcal · {Math.round((f.protein ?? 0) * 10) / 10} g protein per 100 g</div></div>
        </button>
      ))}
      <p className="small">You check the numbers before it's saved to your library.</p>
    </Sheet>
  );
}

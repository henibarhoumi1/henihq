import { useMemo, useState } from "react";
import { Field, Seg, Sheet } from "@/components/Sheet";
import { useBodyActions, useFoods, type Food, type LogRow } from "./api";
import { forGrams } from "./model";

type Meal = LogRow["meal"];
export const MEALS: { id: Meal; name: string }[] = [{ id: "breakfast", name: "Breakfast" }, { id: "lunch", name: "Lunch" }, { id: "dinner", name: "Dinner" }, { id: "snack", name: "Snacks" }];
export function mealNow(): Meal { const h = new Date().getHours(); return h < 11 ? "breakfast" : h < 16 ? "lunch" : h < 21 ? "dinner" : "snack"; }

interface OffProduct { code: string; product_name?: string; brands?: string; serving_quantity?: number; nutriments?: Record<string, number> }
const fromOff = (p: OffProduct): Partial<Food> | null => {
  const k = p.nutriments?.["energy-kcal_100g"] ?? (p.nutriments?.["energy_100g"] ? p.nutriments["energy_100g"] / 4.184 : undefined);
  if (k == null || !p.product_name) return null;
  return { name: [p.product_name, p.brands?.split(",")[0]].filter(Boolean).join(" · ").slice(0, 160), kcal: Math.round(k * 10) / 10,
    protein: p.nutriments?.proteins_100g ?? 0, carbs: p.nutriments?.carbohydrates_100g ?? 0, fat: p.nutriments?.fat_100g ?? 0,
    serving_g: p.serving_quantity && p.serving_quantity > 0 ? Number(p.serving_quantity) : null, serving_name: p.serving_quantity ? "serving" : "", barcode: /^[0-9]{6,14}$/.test(p.code) ? p.code : null, source: "openfoodfacts" };
};

/** Find a food (yours, the starters, the world database, a barcode) or type one in; it works out the calories. */
export function AddFood({ day, meal: startMeal, onClose }: { day: string; meal?: Meal; onClose: () => void }) {
  const foods = useFoods().data ?? [];
  const act = useBodyActions();
  const [tab, setTab] = useState<"find" | "barcode" | "quick">("find");
  const [q, setQ] = useState("");
  const [world, setWorld] = useState<Partial<Food>[]>([]);
  const [busy, setBusy] = useState("");
  const [pick, setPick] = useState<Partial<Food> | null>(null);
  const [grams, setGrams] = useState(100);
  const [meal, setMeal] = useState<Meal>(startMeal ?? mealNow());
  const [quick, setQuick] = useState({ name: "", kcal: 0, protein: 0, carbs: 0, fat: 0, keep: false });
  const [code, setCode] = useState("");

  const mine = useMemo(() => { const s = q.trim().toLowerCase(); return (s ? foods.filter((f) => f.name.toLowerCase().includes(s)) : foods).slice(0, 40); }, [foods, q]);

  async function searchWorld() {
    if (!q.trim()) return;
    setBusy("Searching…");
    try {
      const r = await fetch(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&json=1&page_size=20&fields=code,product_name,brands,nutriments,serving_quantity`);
      const j = await r.json();
      setWorld((j.products as OffProduct[]).map(fromOff).filter(Boolean) as Partial<Food>[]); setBusy("");
    } catch { setBusy("The world database didn't answer. Type the food in under Quick instead."); }
  }
  async function lookup(c: string) {
    const clean = c.replace(/\D/g, "");
    if (!clean) return;
    const local = foods.find((f) => f.barcode === clean);
    if (local) { choose(local); return; }
    setBusy("Looking it up…");
    try {
      const j = await (await fetch(`https://world.openfoodfacts.org/api/v2/product/${clean}.json?fields=code,product_name,brands,nutriments,serving_quantity`)).json();
      const f = j.product ? fromOff({ ...j.product, code: clean }) : null;
      if (f) { setBusy(""); choose(f); } else setBusy("Not in the database. Add it under Quick with the numbers from the label.");
    } catch { setBusy("Couldn't look it up. Try again or add it under Quick."); }
  }
  async function scan(file: File | undefined) {
    if (!file) return;
    const Detector = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (b: ImageBitmap) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
    if (!Detector) { setBusy("This browser can't read barcodes from photos. Type the numbers under the bars."); return; }
    try {
      const found = await new Detector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] }).detect(await createImageBitmap(file));
      if (found[0]) { setCode(found[0].rawValue); void lookup(found[0].rawValue); } else setBusy("No barcode found in that photo. Get closer, or type the numbers.");
    } catch { setBusy("Couldn't read it. Type the numbers instead."); }
  }
  function choose(f: Partial<Food>) { setPick(f); setGrams(f.serving_g ?? 100); }

  async function add() {
    if (!pick) return;
    let food = pick as Food;
    if (!pick.id) food = await act.saveFood(pick); // world foods are kept, so next time they're yours
    const nut = forGrams(food, grams);
    await act.log({ day, meal, food_id: food.id, name: food.name, grams, ...nut });
    onClose();
  }
  async function addQuick() {
    if (!quick.name.trim() || !quick.kcal) return setBusy("A name and the calories.");
    if (quick.keep) await act.saveFood({ name: quick.name.trim(), kcal: quick.kcal, protein: quick.protein, carbs: quick.carbs, fat: quick.fat, serving_g: 100, serving_name: "" });
    await act.log({ day, meal, food_id: null, name: quick.name.trim(), grams: 100, kcal: quick.kcal, protein: quick.protein, carbs: quick.carbs, fat: quick.fat });
    onClose();
  }

  if (pick) {
    const nut = forGrams(pick as Food, grams);
    return (
      <Sheet title={pick.name ?? "Food"} onClose={onClose} foot={<><button type="button" className="btn" onClick={() => setPick(null)}>Back</button><button type="button" className="btn dark" onClick={add}>Add · {nut.kcal} kcal</button></>}>
        <Seg label="Meal" value={meal} onChange={setMeal} options={MEALS} />
        <Field label="How much (g)"><input className="input num" inputMode="decimal" autoFocus value={grams || ""} onChange={(e) => setGrams(Number(e.target.value.replace(",", ".")) || 0)} /></Field>
        <div className="chips">
          {pick.serving_g && [0.5, 1, 1.5, 2].map((k) => <button key={k} type="button" className={"chip" + (grams === pick.serving_g! * k ? " on" : "")} onClick={() => setGrams(pick.serving_g! * k)}>{k} {pick.serving_name || "serving"} · {Math.round(pick.serving_g! * k)} g</button>)}
          {[50, 100, 150, 200, 300].map((g) => <button key={g} type="button" className={"chip" + (grams === g ? " on" : "")} onClick={() => setGrams(g)}>{g} g</button>)}
        </div>
        <section className="stats" style={{ ["--cols" as string]: 4 }}>
          <div><span className="label">Calories</span><span className="stat" style={{ fontSize: 26 }}>{nut.kcal}</span></div>
          <div><span className="label">Protein</span><span className="stat" style={{ fontSize: 26 }}>{nut.protein}</span><span className="small">g</span></div>
          <div><span className="label">Carbs</span><span className="stat" style={{ fontSize: 26 }}>{nut.carbs}</span><span className="small">g</span></div>
          <div><span className="label">Fat</span><span className="stat" style={{ fontSize: 26 }}>{nut.fat}</span><span className="small">g</span></div>
        </section>
        <p className="small">Per 100 g: {pick.kcal} kcal · {pick.protein} g protein · {pick.carbs} g carbs · {pick.fat} g fat{pick.source === "openfoodfacts" ? " · from Open Food Facts" : pick.source === "starter" ? " · typical values, edit in your foods if yours differ" : ""}</p>
      </Sheet>
    );
  }

  return (
    <Sheet title="Add food" onClose={onClose}>
      <Seg label="How" value={tab} onChange={setTab} options={[{ id: "find", name: "Find" }, { id: "barcode", name: "Barcode" }, { id: "quick", name: "Quick" }]} />
      <Seg label="Meal" value={meal} onChange={setMeal} options={MEALS} />
      {tab === "find" && (
        <>
          <form onSubmit={(e) => { e.preventDefault(); void searchWorld(); }} style={{ display: "flex", gap: 8 }}>
            <input className="input" autoFocus placeholder="Chicken, lablabi, Danone…" value={q} onChange={(e) => { setQ(e.target.value); setWorld([]); }} aria-label="Find a food" />
            <button className="btn" disabled={!q.trim()}>World</button>
          </form>
          {busy && <p className="small">{busy}</p>}
          <div>
            {mine.map((f) => (
              <button key={f.id} type="button" className="row click" onClick={() => choose(f)}>
                <div className="r-main"><div className="r-title" style={{ fontSize: 14 }}>{f.name}</div><div className="r-sub">{f.kcal} kcal · {f.protein} g protein per 100 g</div></div>
                <span className="label">{f.source === "mine" ? "YOURS" : f.source === "openfoodfacts" ? "SAVED" : ""}</span>
              </button>
            ))}
            {mine.length === 0 && !world.length && <p className="small">Nothing of yours matches. Press World to search Open Food Facts, or use Quick.</p>}
            {world.length > 0 && <div className="label" style={{ padding: "14px 0 6px" }}>Open Food Facts</div>}
            {world.map((f, i) => (
              <button key={i} type="button" className="row click" onClick={() => choose(f)}>
                <div className="r-main"><div className="r-title" style={{ fontSize: 14 }}>{f.name}</div><div className="r-sub">{f.kcal} kcal · {Math.round((f.protein ?? 0) * 10) / 10} g protein per 100 g</div></div>
              </button>
            ))}
          </div>
        </>
      )}
      {tab === "barcode" && (
        <>
          <label className="btn dark" style={{ cursor: "pointer" }}>Take a photo of the barcode<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => scan(e.target.files?.[0])} /></label>
          <form onSubmit={(e) => { e.preventDefault(); void lookup(code); }} style={{ display: "flex", gap: 8 }}>
            <input className="input num" inputMode="numeric" placeholder="Or type the numbers" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Barcode number" />
            <button className="btn" disabled={!code}>Look up</button>
          </form>
          {busy && <p className="small" role="status">{busy}</p>}
        </>
      )}
      {tab === "quick" && (
        <>
          <Field label="What"><input className="input" autoFocus value={quick.name} onChange={(e) => setQuick({ ...quick, name: e.target.value })} placeholder="Mum's couscous" /></Field>
          <div className="grid2">
            <Field label="Calories"><input className="input num" inputMode="numeric" value={quick.kcal || ""} onChange={(e) => setQuick({ ...quick, kcal: Number(e.target.value) || 0 })} /></Field>
            <Field label="Protein (g)"><input className="input num" inputMode="decimal" value={quick.protein || ""} onChange={(e) => setQuick({ ...quick, protein: Number(e.target.value) || 0 })} /></Field>
          </div>
          <div className="grid2">
            <Field label="Carbs (g)"><input className="input num" inputMode="decimal" value={quick.carbs || ""} onChange={(e) => setQuick({ ...quick, carbs: Number(e.target.value) || 0 })} /></Field>
            <Field label="Fat (g)"><input className="input num" inputMode="decimal" value={quick.fat || ""} onChange={(e) => setQuick({ ...quick, fat: Number(e.target.value) || 0 })} /></Field>
          </div>
          <label style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 14 }}><input type="checkbox" checked={quick.keep} onChange={(e) => setQuick({ ...quick, keep: e.target.checked })} /> Keep it in my foods (these numbers count as per 100 g)</label>
          {busy && <p className="small">{busy}</p>}
          <button type="button" className="btn dark" onClick={addQuick}>Add</button>
        </>
      )}
    </Sheet>
  );
}

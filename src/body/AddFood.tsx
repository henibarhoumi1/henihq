import { useMemo, useRef, useState } from "react";
import { Confirm, Field, Seg, Sheet } from "@/components/Sheet";
import { useBodyActions, useFoods, useMeals, useRecentFoods, type Food, type LogRow, type Meal } from "./api";
import { amountLabel, defaultGrams, forAmount, total } from "./foods";
import { FoodSheet } from "./FoodSheet";
import { Icon } from "@/components/Icon";
import { origin, parseLabel, validBarcode } from "./label";
import { readText } from "./ocr";
import { LiveScanner, scanPhoto } from "./Scanner";

type MealId = LogRow["meal"];
export const MEALS: { id: MealId; name: string }[] = [
  { id: "breakfast", name: "Breakfast" },
  { id: "lunch", name: "Lunch" },
  { id: "dinner", name: "Dinner" },
  { id: "snack", name: "Snacks" },
];
export function mealNow(): MealId {
  const h = new Date().getHours();
  return h < 11 ? "breakfast" : h < 16 ? "lunch" : h < 21 ? "dinner" : "snack";
}

interface Item {
  key: string;
  food: Food;
  grams: number;
}
const keyOf = () => Math.random().toString(36).slice(2);

/**
 * Add to a meal: pick from recent, favourites, saved meals or your whole library; each tap puts a food in
 * the meal with its usual portion; change amounts, see the totals, add them all at once.
 */
export function AddFood({
  day,
  meal: startMeal,
  onClose,
  scan = false,
}: {
  day: string;
  meal?: MealId;
  onClose: () => void;
  scan?: boolean;
}) {
  const foods = useFoods().data ?? [];
  const meals = useMeals().data ?? [];
  const recent = useRecentFoods().data ?? [];
  const act = useBodyActions();
  const [meal, setMeal] = useState<MealId>(startMeal ?? mealNow());
  const [tab, setTab] = useState<"recent" | "fav" | "meals" | "all">("recent");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [newFood, setNewFood] = useState<Partial<Food> | null>(null);
  const [online, setOnline] = useState(scan);
  const [saving, setSaving] = useState(false);
  const [mealName, setMealName] = useState("");
  const [err, setErr] = useState("");
  const byId = useMemo(() => Object.fromEntries(foods.map((f) => [f.id, f])), [foods]);

  const shown: { food: Food; grams?: number }[] = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s)
      return foods
        .filter((f) => s.split(/\s+/).every((w) => f.name.toLowerCase().includes(w)))
        .map((food) => ({ food }));
    if (tab === "recent") {
      const r = recent.map((x) => byId[x.food_id] && { food: byId[x.food_id], grams: x.grams }).filter(Boolean) as {
        food: Food;
        grams: number;
      }[];
      return r.length ? r : foods.filter((f) => f.favorite).map((food) => ({ food }));
    }
    if (tab === "fav") return foods.filter((f) => f.favorite).map((food) => ({ food }));
    return foods.map((food) => ({ food }));
  }, [q, tab, foods, recent, byId]);

  function add(food: Food, grams?: number) {
    setItems((cur) => {
      const i = cur.findIndex((x) => x.food.id === food.id);
      if (i >= 0) {
        const g = cur[i].grams + (food.servings[0]?.g ?? 100);
        return cur.map((x, j) => (j === i ? { ...x, grams: g } : x));
      }
      return [...cur, { key: keyOf(), food, grams: grams ?? defaultGrams(food) }];
    });
  }
  function addMeal(m: Meal) {
    const its = m.items
      .map((it) => byId[it.food_id ?? ""] && { key: keyOf(), food: byId[it.food_id!], grams: it.grams })
      .filter(Boolean) as Item[];
    setItems((cur) => [...cur, ...its]);
  }
  const rows = items.map((x) => forAmount(x.food, x.grams));
  const sum = total(rows);

  async function commit() {
    await act.logMany(
      items.map((x, i) => ({ day, meal, food_id: x.food.id, name: x.food.name, grams: x.grams, ...rows[i] })),
    );
    onClose();
  }
  async function saveMeal() {
    if (!mealName.trim()) return setErr("Name the meal.");
    await act.saveMeal({
      name: mealName,
      items: items.map((x) => ({ food_id: x.food.id, name: x.food.name, grams: x.grams })),
    });
    setSaving(false);
    setMealName("");
    setTab("meals");
  }

  if (newFood)
    return (
      <FoodSheet
        food={newFood}
        onClose={() => setNewFood(null)}
        onSaved={(f) => {
          setNewFood(null);
          add(f);
        }}
      />
    );
  if (online)
    return (
      <FindOnline
        onClose={() => (scan ? onClose() : setOnline(false))}
        onFound={(f) => {
          setOnline(false);
          add(f);
        }}
      />
    );

  return (
    <Sheet
      title={`Add to ${MEALS.find((m) => m.id === meal)!.name.toLowerCase()}`}
      onClose={onClose}
      foot={
        items.length ? (
          <>
            <button type="button" className="btn" onClick={() => setSaving(true)}>
              Save as meal
            </button>
            <button type="button" className="btn dark" onClick={commit}>
              Add {items.length} · {sum.kcal} kcal
            </button>
          </>
        ) : (
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        )
      }
    >
      <Seg label="Meal" value={meal} onChange={setMeal} options={MEALS} />
      <input
        className="input"
        placeholder={`Search ${foods.length} foods`}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search your foods"
      />
      {!q && (
        <div className="chips">
          {(
            [
              ["recent", "Recent"],
              ["fav", "Favourites"],
              ["meals", `Meals · ${meals.length}`],
              ["all", "All"],
            ] as const
          ).map(([k, n]) => (
            <button key={k} type="button" className={"chip" + (tab === k ? " on" : "")} onClick={() => setTab(k)}>
              {n}
            </button>
          ))}
        </div>
      )}

      <div
        style={{
          flex: "none",
          minHeight: 150,
          maxHeight: items.length ? "34vh" : "52vh",
          overflowY: "auto",
          margin: "0 -4px",
          padding: "0 4px",
        }}
      >
        {!q && tab === "meals" ? (
          <>
            {meals.length === 0 && (
              <p className="small" style={{ padding: "10px 0" }}>
                No saved meals yet. Put foods together below, then "Save as meal" to add them again with one tap.
              </p>
            )}
            {meals.map((m) => {
              const t = total(
                m.items.map((it) =>
                  byId[it.food_id ?? ""]
                    ? forAmount(byId[it.food_id!], it.grams)
                    : { kcal: 0, protein: 0, carbs: 0, fat: 0 },
                ),
              );
              return (
                <div key={m.id} className="row" style={{ padding: "11px 0" }}>
                  <button
                    type="button"
                    className="r-main"
                    onClick={() => addMeal(m)}
                    style={{ border: 0, background: "none", padding: 0, textAlign: "left" }}
                  >
                    <div className="r-title" style={{ fontSize: 14 }}>
                      {m.name}
                    </div>
                    <div className="r-sub">
                      {m.items.map((it) => it.name).join(", ")} · {t.kcal} kcal · {t.protein} g protein
                    </div>
                  </button>
                  <Confirm className="btn small" ask="Delete?" onConfirm={() => act.removeMeal(m.id)}>
                    ×
                  </Confirm>
                </div>
              );
            })}
          </>
        ) : (
          <>
            {shown.length === 0 && (
              <p className="small" style={{ padding: "10px 0" }}>
                {q
                  ? `Nothing called "${q}". Create it, or look it up online.`
                  : tab === "fav"
                    ? "Tap the star on a food to keep it here."
                    : "Foods you add show up here."}
              </p>
            )}
            {shown.map(({ food: f, grams }) => {
              const g = grams ?? defaultGrams(f);
              const n = forAmount(f, g);
              const inMeal = items.some((x) => x.food.id === f.id);
              return (
                <div key={f.id} className="row" style={{ padding: "10px 0" }}>
                  <button
                    type="button"
                    className="r-main"
                    onClick={() => add(f, grams)}
                    style={{ border: 0, background: "none", padding: 0, textAlign: "left" }}
                    aria-label={`Add ${f.name}`}
                  >
                    <div className="r-title" style={{ fontSize: 14 }}>
                      {f.name}
                      {f.estimate && (
                        <span className="label" style={{ marginLeft: 8 }}>
                          EST.
                        </span>
                      )}
                    </div>
                    <div className="r-sub">
                      {amountLabel(f, g)} · {n.kcal} kcal · {n.protein} g protein
                    </div>
                  </button>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <button
                      type="button"
                      aria-label={f.favorite ? "Remove from favourites" : "Add to favourites"}
                      aria-pressed={f.favorite}
                      onClick={() => act.favorite(f.id, !f.favorite)}
                      style={{
                        border: 0,
                        background: "none",
                        fontSize: 20,
                        color: f.favorite ? "var(--violet)" : "rgba(255,255,255,0.3)",
                        padding: 6,
                      }}
                    >
                      ★
                    </button>
                    <button
                      type="button"
                      className={"btn small" + (inMeal ? " dark" : "")}
                      onClick={() => add(f, grams)}
                    >
                      {inMeal ? "+1" : "Add"}
                    </button>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn small"
          onClick={() => setNewFood({ name: q, kcal: 0, protein: 0, carbs: 0, fat: 0, unit: "g", servings: [] })}
        >
          + New food{q ? ` "${q}"` : ""}
        </button>
        <button type="button" className="btn small" onClick={() => setOnline(true)}>
          Scan a barcode or read a label
        </button>
      </div>

      {items.length > 0 && (
        <div
          style={{
            borderTop: "1px solid var(--line)",
            paddingTop: 12,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <b>In this meal</b>
            <span className="num small">
              <b>{sum.kcal} kcal</b> · {sum.protein} P · {sum.carbs} C · {sum.fat} F
            </span>
          </div>
          {items.map((x, i) => (
            <Amount
              key={x.key}
              item={x}
              n={rows[i].kcal}
              onGrams={(grams) => setItems(items.map((y) => (y.key === x.key ? { ...y, grams } : y)))}
              onRemove={() => setItems(items.filter((y) => y.key !== x.key))}
            />
          ))}
          {saving && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveMeal();
              }}
              style={{ display: "flex", gap: 8 }}
            >
              <input
                className="input"
                autoFocus
                placeholder="Usual breakfast"
                value={mealName}
                onChange={(e) => setMealName(e.target.value)}
                aria-label="Meal name"
              />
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
export function Amount({
  item,
  n,
  onGrams,
  onRemove,
}: {
  item: { food: Food; grams: number };
  n: number;
  onGrams: (g: number) => void;
  onRemove?: () => void;
}) {
  const f = item.food;
  const step = f.servings[0]?.g ?? (f.unit === "ml" ? 50 : 25);
  const unit = f.unit === "ml" ? "ml" : "g";
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        paddingBottom: 10,
        borderBottom: "1px solid var(--hair)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
        <span style={{ fontSize: 14, fontWeight: 700, minWidth: 0 }}>{f.name}</span>
        <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <span className="num small">{n} kcal</span>
          {onRemove && (
            <button type="button" className="btn small" onClick={onRemove} aria-label={`Remove ${f.name}`}>
              ×
            </button>
          )}
        </span>
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn small"
          onClick={() => onGrams(Math.max(step / 2, item.grams - step / 2))}
          aria-label="Less"
        >
          −
        </button>
        <input
          className="input num"
          inputMode="decimal"
          value={item.grams}
          onChange={(e) => onGrams(Number(e.target.value.replace(",", ".")) || 0)}
          style={{ width: 80, minHeight: 34, padding: "4px 8px" }}
          aria-label={`Amount of ${f.name} in ${unit}`}
        />
        <span className="small">{unit}</span>
        <button type="button" className="btn small" onClick={() => onGrams(item.grams + step / 2)} aria-label="More">
          +
        </button>
        {!f.servings.some((s) => s.g === item.grams) && (
          <span className="small" style={{ color: "var(--label)" }}>
            {amountLabel(f, item.grams)}
          </span>
        )}
      </div>
      {f.servings.length > 0 && (
        <div className="chips">
          {f.servings.map((s) => (
            <button
              key={s.name}
              type="button"
              className={"chip" + (item.grams === s.g ? " on" : "")}
              onClick={() => onGrams(s.g)}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface OffProduct {
  code: string;
  product_name?: string;
  product_name_fr?: string;
  generic_name_fr?: string;
  brands?: string;
  serving_quantity?: number | string;
  quantity?: string;
  nutriments?: Record<string, number>;
  image_front_small_url?: string;
  countries_tags?: string[];
}
function fromOff(p: OffProduct): Partial<Food> & { complete: boolean } {
  const n = p.nutriments ?? {};
  const k =
    n["energy-kcal_100g"] ??
    (n["energy_100g"] ? n["energy_100g"] / 4.184 : n["energy-kj_100g"] ? n["energy-kj_100g"] / 4.184 : undefined);
  const name = [p.product_name_fr || p.product_name || p.generic_name_fr, p.brands?.split(",")[0]]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 160);
  const per = (key: string) => (n[key + "_100g"] != null ? Math.round(Number(n[key + "_100g"]) * 10) / 10 : 0);
  const sq = Number(p.serving_quantity);
  return {
    name,
    kcal: k != null ? Math.round(k * 10) / 10 : 0,
    protein: per("proteins"),
    carbs: per("carbohydrates"),
    fat: per("fat"),
    unit: /ml|cl|\bl\b/i.test(p.quantity ?? "") ? "ml" : "g",
    servings: sq > 0 ? [{ name: "1 serving", g: sq }] : [],
    barcode: /^[0-9]{6,14}$/.test(p.code) ? p.code : null,
    source: "openfoodfacts",
    complete: k != null && n.proteins_100g != null,
  };
}

type Step =
  | { kind: "menu" }
  | { kind: "scan" }
  | { kind: "busy"; text: string }
  | { kind: "label"; barcode: string | null; name: string };

/** Packaged food: scan the barcode live, or read the nutrition label from a photo. Checked before it's saved. */
function FindOnline({ onClose, onFound }: { onClose: () => void; onFound: (f: Food) => void }) {
  const foods = useFoods().data ?? [];
  const [step, setStep] = useState<Step>({ kind: "menu" });
  const [q, setQ] = useState("");
  const [tn, setTn] = useState(true);
  const [code, setCode] = useState("");
  const [list, setList] = useState<(Partial<Food> & { complete: boolean })[]>([]);
  const [msg, setMsg] = useState("");
  const [edit, setEdit] = useState<Partial<Food> | null>(null);
  const photo = useRef<HTMLInputElement>(null);
  const labelPic = useRef<HTMLInputElement>(null);

  async function lookup(raw: string) {
    const c = raw.replace(/\D/g, "");
    if (!c) return;
    if (!validBarcode(c)) {
      setMsg(`${c} doesn't look like a complete barcode. Check the numbers under the bars.`);
      setStep({ kind: "menu" });
      return;
    }
    const mine = foods.find((f) => f.barcode === c);
    if (mine) return onFound(mine);
    setStep({ kind: "busy", text: `Looking up ${c}${origin(c) ? ` (${origin(c)})` : ""}…` });
    try {
      const r = await fetch(
        `https://world.openfoodfacts.org/api/v2/product/${c}.json?fields=code,product_name,product_name_fr,generic_name_fr,brands,nutriments,serving_quantity,quantity,image_front_small_url`,
      );
      const j = await r.json();
      if (j.status === 1 && j.product) {
        const f = fromOff({ ...j.product, code: c });
        if (f.complete) {
          setStep({ kind: "menu" });
          setEdit(f);
          return;
        }
        setMsg(
          `Found "${f.name || c}", but without its nutrition values. Take a photo of the label and HQ reads them.`,
        );
        setStep({ kind: "label", barcode: c, name: f.name ?? "" });
        return;
      }
      setMsg(
        `${c} isn't in Open Food Facts yet${origin(c) === "Tunisia" ? " (many Tunisian products aren't)" : ""}. Take a photo of the nutrition label and HQ reads it.`,
      );
      setStep({ kind: "label", barcode: c, name: "" });
    } catch {
      setMsg("Couldn't reach Open Food Facts. Read the label instead, or try again.");
      setStep({ kind: "label", barcode: c, name: "" });
    }
  }
  async function fromPhoto(f?: File) {
    if (!f) return;
    setStep({ kind: "busy", text: "Reading the barcode…" });
    const c = await scanPhoto(f);
    if (c) void lookup(c);
    else {
      setMsg("No barcode found in that photo. Get closer with good light, or type the numbers.");
      setStep({ kind: "menu" });
    }
  }
  async function readLabel(f: File | undefined, barcode: string | null, name: string) {
    if (!f) return;
    setStep({ kind: "busy", text: "Reading the label… the first time takes a few seconds" });
    try {
      const text = await readText(f, (p, what) =>
        setStep({
          kind: "busy",
          text: what.includes("recogniz")
            ? `Reading the label… ${Math.round(p * 100)}%`
            : "Getting the label reader ready…",
        }),
      );
      const v = parseLabel(text);
      const got = [v.kcal, v.protein, v.carbs, v.fat].filter((x) => x != null).length;
      setMsg(
        got === 0
          ? "Couldn't find nutrition values in that photo. Fill the label flat in the frame, in good light, and try again."
          : v.check === "off"
            ? "Read it, but the numbers don't add up: check them against the label before saving."
            : got < 4
              ? "Read some of it: fill in what's missing from the label."
              : "",
      );
      if (got === 0) {
        setStep({ kind: "label", barcode, name });
        return;
      }
      setStep({ kind: "menu" });
      setEdit({
        name,
        kcal: v.kcal ?? 0,
        protein: v.protein ?? 0,
        carbs: v.carbs ?? 0,
        fat: v.fat ?? 0,
        unit: v.per,
        servings: v.serving ? [{ name: "1 serving", g: v.serving }] : [],
        barcode,
        source: "mine",
        estimate: v.check !== "ok",
        note: "Read from the label photo.",
      });
    } catch (e) {
      setMsg("The label reader couldn't start: " + (e as Error).message);
      setStep({ kind: "label", barcode, name });
    }
  }
  async function search() {
    setStep({ kind: "busy", text: "Searching…" });
    try {
      const country = tn ? "&tagtype_0=countries&tag_contains_0=contains&tag_0=tunisia" : "";
      const j = await (
        await fetch(
          `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=24${country}&fields=code,product_name,product_name_fr,brands,nutriments,serving_quantity,quantity`,
        )
      ).json();
      const r = (j.products as OffProduct[]).map(fromOff).filter((f) => f.name);
      setList(r);
      setMsg(
        r.length
          ? ""
          : tn
            ? "Nothing found in Tunisian products. Try without the filter, or scan it."
            : "Nothing found.",
      );
      setStep({ kind: "menu" });
    } catch {
      setMsg("Open Food Facts didn't answer. Scan the label instead.");
      setStep({ kind: "menu" });
    }
  }

  if (edit) return <FoodSheet food={edit} onClose={() => setEdit(null)} onSaved={onFound} />;
  if (step.kind === "scan")
    return (
      <LiveScanner
        onClose={() => setStep({ kind: "menu" })}
        onCode={(c) => {
          setCode(c);
          void lookup(c);
        }}
      />
    );
  return (
    <Sheet title="Scan food" onClose={onClose}>
      {step.kind === "busy" ? (
        <div className="panel" style={{ alignItems: "center", textAlign: "center", padding: 32 }}>
          <span className="mark big" aria-hidden="true">
            HB
          </span>
          <p role="status" style={{ margin: 0 }}>
            {step.text}
          </p>
        </div>
      ) : step.kind === "label" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {msg && <p style={{ margin: 0 }}>{msg}</p>}
          <Field label="Name">
            <input
              className="input"
              value={step.name}
              onChange={(e) => setStep({ ...step, name: e.target.value })}
              placeholder="Délice yaourt fraise"
            />
          </Field>
          <button type="button" className="btn dark" onClick={() => labelPic.current?.click()}>
            <Icon name="camera" size={18} />
            Photo of the nutrition label
          </button>
          <input
            ref={labelPic}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              void readLabel(e.target.files?.[0], step.barcode, step.name);
              e.target.value = "";
            }}
          />
          <p className="small" style={{ margin: 0 }}>
            Fill the frame with the table, flat, in good light. HQ reads the per 100 g column; you check the numbers
            before saving.
          </p>
          <button
            type="button"
            className="btn"
            onClick={() =>
              setEdit({
                name: step.name,
                kcal: 0,
                protein: 0,
                carbs: 0,
                fat: 0,
                unit: "g",
                servings: [],
                barcode: step.barcode,
                source: "mine",
              })
            }
          >
            Type the numbers myself
          </button>
          <button
            type="button"
            className="btn small"
            style={{ alignSelf: "flex-start" }}
            onClick={() => {
              setStep({ kind: "menu" });
              setMsg("");
            }}
          >
            Back
          </button>
        </div>
      ) : (
        <>
          <div className="scan-choices">
            <button
              type="button"
              className="scan-choice"
              onClick={() => {
                setMsg("");
                setStep({ kind: "scan" });
              }}
            >
              <Icon name="camera" size={26} />
              <b>Scan the barcode</b>
              <span className="small">Live camera</span>
            </button>
            <button
              type="button"
              className="scan-choice"
              onClick={() => {
                setMsg("");
                setStep({ kind: "label", barcode: null, name: "" });
              }}
            >
              <Icon name="list" size={26} />
              <b>Read the label</b>
              <span className="small">Photo of the nutrition table</span>
            </button>
          </div>
          {msg && (
            <p className="small" role="status" style={{ margin: 0 }}>
              {msg}
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void lookup(code);
            }}
            style={{ display: "flex", gap: 8 }}
          >
            <input
              className="input num"
              inputMode="numeric"
              placeholder="Or type the barcode numbers"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              aria-label="Barcode"
            />
            <button className="btn" disabled={!code}>
              Look up
            </button>
          </form>
          <button
            type="button"
            className="btn small"
            style={{ alignSelf: "flex-start" }}
            onClick={() => photo.current?.click()}
          >
            <Icon name="upload" size={14} />
            Barcode from a photo
          </button>
          <input
            ref={photo}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              void fromPhoto(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <Field label="Search Open Food Facts">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void search();
              }}
              style={{ display: "flex", gap: 8 }}
            >
              <input
                className="input"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Brand and product: Délice, Vitalait, Saïda…"
                aria-label="Search online"
              />
              <button className="btn" disabled={!q.trim()}>
                Search
              </button>
            </form>
          </Field>
          <label className="check">
            <input type="checkbox" checked={tn} onChange={(e) => setTn(e.target.checked)} /> Only products sold in
            Tunisia
          </label>
          {list.map((f, i) => (
            <button
              key={i}
              type="button"
              className="row click"
              onClick={() =>
                f.complete ? setEdit(f) : setStep({ kind: "label", barcode: f.barcode ?? null, name: f.name ?? "" })
              }
            >
              <div className="r-main">
                <div className="r-title" style={{ fontSize: 14 }}>
                  {f.name}
                </div>
                <div className="r-sub">
                  {f.complete
                    ? `${f.kcal} kcal · ${f.protein} g protein per 100 ${f.unit}`
                    : "No nutrition values yet: read the label"}
                </div>
              </div>
            </button>
          ))}
          <p className="small">
            Everything is checked by you before it's saved to your foods. Once saved, scanning the same barcode finds it
            instantly.
          </p>
        </>
      )}
    </Sheet>
  );
}

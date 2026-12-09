// Foods, portions, recipes and the "add to meal" basket. Values are per 100 g (or 100 ml).

export interface Serving {
  name: string;
  g: number;
}
export interface Ingredient {
  food_id: string | null;
  name: string;
  grams: number;
}
export interface FoodLike {
  id?: string;
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  unit?: "g" | "ml";
  servings?: Serving[];
}
export interface Nutrients {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

/** The name as the database compares it: no case, accents, spaces or punctuation. */
export function normName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** A food already in the library that's probably the same thing: same letters, a plural, or a typo. */
export function similar<T extends { id: string; name: string }>(name: string, foods: T[], exceptId?: string): T | null {
  const n = normName(name).replace(/s$/, "");
  if (n.length < 3) return null;
  for (const f of foods) {
    if (f.id === exceptId) continue;
    const m = normName(f.name).replace(/s$/, "");
    if (m === n) return f;
    if (Math.min(m.length, n.length) >= 6 && distance(m, n) <= (Math.min(m.length, n.length) >= 10 ? 2 : 1)) return f;
  }
  return null;
}

const r1 = (x: number) => Math.round(x * 10) / 10;

export function forAmount(f: Nutrients, grams: number): Nutrients {
  return {
    kcal: Math.round((f.kcal * grams) / 100),
    protein: r1((f.protein * grams) / 100),
    carbs: r1((f.carbs * grams) / 100),
    fat: r1((f.fat * grams) / 100),
  };
}

export function total(rows: Nutrients[]): Nutrients {
  const t = rows.reduce(
    (a, r) => ({
      kcal: a.kcal + Number(r.kcal),
      protein: a.protein + Number(r.protein),
      carbs: a.carbs + Number(r.carbs),
      fat: a.fat + Number(r.fat),
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  );
  return { kcal: Math.round(t.kcal), protein: r1(t.protein), carbs: r1(t.carbs), fat: r1(t.fat) };
}

/** Values entered for one portion, turned into per 100 g. */
export function per100FromServing(v: Nutrients, grams: number): Nutrients {
  if (!(grams > 0)) return v;
  const k = 100 / grams;
  return { kcal: r1(v.kcal * k), protein: r1(v.protein * k), carbs: r1(v.carbs * k), fat: r1(v.fat * k) };
}

/**
 * A recipe's values per 100 g of the finished dish. `cooked` is the weight after cooking when you know it
 * (water leaves, oil stays); without it, the raw weights add up.
 */
export function recipeValues(
  items: Ingredient[],
  foods: FoodLike[],
  cooked?: number | null,
): { per100: Nutrients; totals: Nutrients; weight: number } {
  const rows = items.map((it) => {
    const f = foods.find((x) => x.id === it.food_id);
    return f ? forAmount(f, it.grams) : { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  });
  const totals = total(rows);
  const raw = items.reduce((t, it) => t + it.grams, 0);
  const weight = cooked && cooked > 0 ? cooked : raw;
  return {
    totals,
    weight,
    per100: weight > 0 ? per100FromServing(totals, weight) : { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  };
}

/** How an amount reads: "1 can (160 g can, drained)", "2 × 1 slice", "1.5 × 1 glass", or "150 g". */
export function amountLabel(f: FoodLike, grams: number): string {
  const unit = f.unit === "ml" ? "ml" : "g";
  for (const s of f.servings ?? []) {
    const k = grams / s.g;
    if (Math.abs(k - Math.round(k * 2) / 2) < 0.01 && k > 0) {
      const n = Math.round(k * 2) / 2;
      return n === 1 ? s.name : `${n} × ${s.name}`;
    }
  }
  return `${Math.round(grams)} ${unit}`;
}

/** The amount a food is added with the first time: a "Regular" portion if it has one, else its first portion, else 100 g. */
export const defaultGrams = (f: FoodLike) =>
  f.servings?.find((s) => /^regular/i.test(s.name))?.g ?? f.servings?.[0]?.g ?? 100;

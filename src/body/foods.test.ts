import { describe, expect, it } from "vitest";
import {
  amountLabel,
  defaultGrams as dg,
  forAmount,
  normName,
  per100FromServing,
  recipeValues,
  similar,
  total,
} from "./foods";

const tuna = {
  id: "t",
  name: "Tuna in oil, drained",
  kcal: 198,
  protein: 29.1,
  carbs: 0,
  fat: 8.2,
  servings: [{ name: "1 can", g: 112 }],
};
const oats = { id: "o", name: "Oats", kcal: 389, protein: 16.9, carbs: 66.3, fat: 6.9 };
const milk = {
  id: "m",
  name: "Milk, half-skimmed",
  kcal: 46,
  protein: 3.2,
  carbs: 4.8,
  fat: 1.6,
  unit: "ml" as const,
  servings: [{ name: "1 glass", g: 250 }],
};

describe("foods", () => {
  it("compares names the way the database does", () => {
    expect(normName("Makloub, Régular ")).toBe("makloubregular");
  });
  it("catches near-duplicates but not different foods", () => {
    const lib = [
      { id: "1", name: "Makloub, regular" },
      { id: "2", name: "Chapati, small" },
      { id: "3", name: "Salami" },
    ];
    expect(similar("makloub regular", lib)?.id).toBe("1");
    expect(similar("Makloub, regulars", lib)?.id).toBe("1");
    expect(similar("Makloub, reguler", lib)?.id).toBe("1");
    expect(similar("Chapati, large", lib)).toBeNull();
    expect(similar("Salami", lib, "3")).toBeNull();
  });
  it("adds a meal up", () => {
    const rows = [forAmount(tuna, 112), forAmount(oats, 50), forAmount(milk, 250)];
    expect(rows[0]).toEqual({ kcal: 222, protein: 32.6, carbs: 0, fat: 9.2 });
    expect(total(rows)).toEqual({ kcal: 532, protein: 49.1, carbs: 45.2, fat: 16.7 });
  });
  it("turns a portion's numbers into per 100 g", () => {
    expect(per100FromServing({ kcal: 840, protein: 38.5, carbs: 91, fat: 35 }, 350)).toEqual({
      kcal: 240,
      protein: 11,
      carbs: 26,
      fat: 10,
    });
  });
  it("works out a recipe, raw or cooked weight", () => {
    const eggs = { id: "e", name: "Eggs", kcal: 143, protein: 12.6, carbs: 0.7, fat: 9.5 };
    const r = recipeValues(
      [
        { food_id: "e", name: "Eggs", grams: 150 },
        { food_id: "o", name: "Oats", grams: 50 },
      ],
      [eggs, oats],
    );
    expect(r.totals.kcal).toBe(410);
    expect(r.weight).toBe(200);
    expect(r.per100.kcal).toBe(205);
    expect(recipeValues([{ food_id: "e", name: "Eggs", grams: 150 }], [eggs], 120).per100.kcal).toBe(179.2);
  });
  it("reads amounts in portions when it can", () => {
    expect(amountLabel(tuna, 112)).toBe("1 can");
    expect(amountLabel(tuna, 224)).toBe("2 × 1 can");
    expect(amountLabel(milk, 375)).toBe("1.5 × 1 glass");
    expect(amountLabel(milk, 100)).toBe("100 ml");
    expect(amountLabel(oats, 63)).toBe("63 g");
  });
});

it("dishes with sizes start at Regular", () => {
  expect(
    dg({
      name: "Makloub",
      kcal: 240,
      protein: 11,
      carbs: 26,
      fat: 10,
      servings: [
        { name: "Small", g: 250 },
        { name: "Regular", g: 350 },
        { name: "Large", g: 450 },
      ],
    }),
  ).toBe(350);
  expect(dg({ name: "Oats", kcal: 389, protein: 13, carbs: 60, fat: 7 })).toBe(100);
});

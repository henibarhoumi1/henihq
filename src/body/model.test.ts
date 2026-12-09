import { describe, expect, it } from "vitest";
import { bmr, burned, cardioMet, forGrams, liftingKcal, targets, type Profile } from "./model";

const heni: Profile = {
  sex: "male",
  birth_year: 1996,
  height_cm: 180,
  weight_kg: 80,
  activity: 1.55,
  rate_kg_week: 0,
  protein_per_kg: 2,
  water_goal_ml: null,
  creatine_goal_g: 5,
};
const today = new Date("2026-12-09");

describe("body", () => {
  it("works out rest and maintenance (Mifflin-St Jeor)", () => {
    expect(bmr("male", 80, 180, 30)).toBe(1780);
    expect(bmr("female", 60, 165, 30)).toBe(1320);
    const t = targets(heni, today)!;
    expect(t.maintain).toBe(2759);
    expect(t.target).toBe(2760);
    expect(t.protein).toBe(160);
    expect(t.water).toBe(2750);
  });
  it("cuts and bulks from the pace, never below rest", () => {
    expect(targets({ ...heni, rate_kg_week: -0.5 }, today)!.target).toBe(2210);
    expect(targets({ ...heni, rate_kg_week: 0.25 }, today)!.target).toBe(3030);
    const hard = targets({ ...heni, rate_kg_week: -1 }, today)!;
    expect(hard.target).toBe(1780);
    expect(hard.floorHit).toBe(true);
  });
  it("keeps macros inside the calories", () => {
    const t = targets({ ...heni, rate_kg_week: -0.5 }, today)!;
    expect(t.protein * 4 + t.fat * 9 + t.carbs * 4).toBeLessThanOrEqual(t.target + 4);
  });
  it("needs the basics", () => {
    expect(targets({ ...heni, height_cm: null }, today)).toBeNull();
  });
  it("burns calories by activity", () => {
    expect(cardioMet("run", "moderate", 30, 5)).toBe(10.5);
    expect(burned(10.5, 80, 30)).toBe(420);
    expect(cardioMet("bike", "hard", 60, null)).toBe(10);
    expect(liftingKcal(80, 60)).toBe(400);
    expect(liftingKcal(80, 300)).toBe(800);
  });
  it("scales foods by weight", () => {
    expect(forGrams({ kcal: 130, protein: 2.7, carbs: 28, fat: 0.3 }, 200)).toEqual({
      kcal: 260,
      protein: 5.4,
      carbs: 56,
      fat: 0.6,
    });
  });
});

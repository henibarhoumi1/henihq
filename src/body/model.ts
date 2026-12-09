// Body arithmetic: what you burn at rest and in a day, the target for the pace you choose, macros, water,
// and calories burned by cardio or lifting. Standard formulas (Mifflin-St Jeor, MET tables): estimates,
// good to about ±10%; your weight trend over a few weeks is the real judge.

export type Sex = "male" | "female";
export interface Profile {
  sex: Sex;
  birth_year: number | null;
  height_cm: number | null;
  weight_kg: number | null;
  activity: number;
  rate_kg_week: number;
  protein_per_kg: number;
  water_goal_ml: number | null;
  creatine_goal_g: number;
}

export const ACTIVITY: { v: number; name: string; hint: string }[] = [
  { v: 1.2, name: "Desk, little movement", hint: "Mostly sitting, no training" },
  { v: 1.375, name: "Light", hint: "Training 1–3 times a week" },
  { v: 1.55, name: "Active", hint: "Training 3–5 times a week" },
  { v: 1.725, name: "Very active", hint: "Hard training 6–7 times a week" },
  { v: 1.9, name: "Athlete", hint: "Twice a day, or a physical job plus training" },
];

export function age(birthYear: number | null, today = new Date()): number | null {
  return birthYear ? today.getFullYear() - birthYear : null;
}

/** Calories burned at complete rest (Mifflin-St Jeor). */
export function bmr(sex: Sex, kg: number, cm: number, years: number): number {
  return Math.round(10 * kg + 6.25 * cm - 5 * years + (sex === "male" ? 5 : -161));
}

const KCAL_PER_KG = 7700;

export interface Targets {
  bmr: number;
  maintain: number;
  target: number;
  floorHit: boolean;
  protein: number;
  fat: number;
  carbs: number;
  water: number;
  weeklyChange: number;
}

/** Everything the sliders show. Never below what a body needs at rest (and 1500 / 1200 kcal). */
export function targets(p: Profile, today = new Date()): Targets | null {
  const years = age(p.birth_year, today);
  if (!p.weight_kg || !p.height_cm || years == null) return null;
  const b = bmr(p.sex, p.weight_kg, p.height_cm, years);
  const maintain = Math.round(b * p.activity);
  const raw = maintain + (p.rate_kg_week * KCAL_PER_KG) / 7;
  const floor = Math.max(b, p.sex === "male" ? 1500 : 1200);
  const target = Math.round(Math.max(raw, floor) / 10) * 10;
  const protein = Math.round(p.protein_per_kg * p.weight_kg);
  const fat = Math.round(Math.max(0.8 * p.weight_kg, (target * 0.25) / 9));
  const carbs = Math.max(0, Math.round((target - protein * 4 - fat * 9) / 4));
  const water = p.water_goal_ml ?? Math.round((35 * p.weight_kg) / 250) * 250;
  return {
    bmr: b,
    maintain,
    target,
    floorHit: raw < floor,
    protein,
    fat,
    carbs,
    water,
    weeklyChange: Math.round((((target - maintain) * 7) / KCAL_PER_KG) * 100) / 100,
  };
}

export type CardioKind =
  | "run"
  | "walk"
  | "bike"
  | "stationary_bike"
  | "row"
  | "swim"
  | "elliptical"
  | "stairs"
  | "jump_rope"
  | "hiit"
  | "football"
  | "padel"
  | "boxing"
  | "other";
export type Intensity = "easy" | "moderate" | "hard";
export const CARDIO: { id: CardioKind; name: string; met: [number, number, number]; distance?: boolean }[] = [
  { id: "run", name: "Running", met: [8.3, 9.8, 11.5], distance: true },
  { id: "walk", name: "Walking", met: [2.8, 3.5, 5], distance: true },
  { id: "bike", name: "Cycling", met: [5.8, 8, 10], distance: true },
  { id: "stationary_bike", name: "Stationary bike", met: [4.8, 6.8, 8.8] },
  { id: "row", name: "Rowing machine", met: [4.8, 7, 8.5] },
  { id: "swim", name: "Swimming", met: [6, 8.3, 10], distance: true },
  { id: "elliptical", name: "Elliptical", met: [5, 6.8, 8] },
  { id: "stairs", name: "Stairs / StairMaster", met: [4, 8.8, 9] },
  { id: "jump_rope", name: "Jump rope", met: [8.8, 11.8, 12.3] },
  { id: "hiit", name: "HIIT / circuit", met: [6, 8, 10] },
  { id: "football", name: "Football", met: [7, 8, 10] },
  { id: "padel", name: "Padel / tennis", met: [5, 6, 7.3] },
  { id: "boxing", name: "Boxing", met: [5.5, 7.8, 9] },
  { id: "other", name: "Other", met: [4, 6, 8] },
];
const LEVEL = { easy: 0, moderate: 1, hard: 2 } as const;

/** MET for a piece of cardio. Running and walking with a distance use their pace (ACSM equations). */
export function cardioMet(kind: CardioKind, intensity: Intensity, minutes: number, km: number | null): number {
  if (km && minutes > 0 && (kind === "run" || kind === "walk")) {
    const mPerMin = (km * 1000) / minutes;
    const vo2 = kind === "run" ? 0.2 * mPerMin + 3.5 : 0.1 * mPerMin + 3.5;
    return Math.round((vo2 / 3.5) * 10) / 10;
  }
  return (CARDIO.find((c) => c.id === kind) ?? CARDIO[CARDIO.length - 1]).met[LEVEL[intensity]];
}

/** Calories burned: MET × kg × hours. */
export const burned = (met: number, kg: number, minutes: number) => Math.round(met * kg * (minutes / 60));

/** A weight session: about 5 MET for the time you were there (rests included), capped at 2 hours. */
export const liftingKcal = (kg: number, minutes: number, intensity: Intensity = "moderate") =>
  burned([3.5, 5, 6][LEVEL[intensity]], kg, Math.min(minutes, 120));

export const sumLog = (rows: { kcal: number; protein: number; carbs: number; fat: number }[]) =>
  rows.reduce(
    (t, r) => ({
      kcal: t.kcal + Number(r.kcal),
      protein: t.protein + Number(r.protein),
      carbs: t.carbs + Number(r.carbs),
      fat: t.fat + Number(r.fat),
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  );

/** Nutrients for an amount of a food given per 100 g. */
export const forGrams = (f: { kcal: number; protein: number; carbs: number; fat: number }, g: number) => ({
  kcal: Math.round((f.kcal * g) / 100),
  protein: Math.round((f.protein * g) / 10) / 10,
  carbs: Math.round((f.carbs * g) / 10) / 10,
  fat: Math.round((f.fat * g) / 10) / 10,
});

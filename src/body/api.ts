import { useQuery, useQueryClient } from "@tanstack/react-query";
import { iso } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import { enqueue } from "@/lib/queue";
import type { CardioKind, Intensity, Profile } from "./model";
import type { Ingredient, Serving } from "./foods";

export interface Food {
  id: string;
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  barcode: string | null;
  source: string;
  unit: "g" | "ml";
  servings: Serving[];
  favorite: boolean;
  estimate: boolean;
  note: string;
  recipe: Ingredient[] | null;
  steps?: string;
  makes?: number | null;
  minutes?: number | null;
  photo?: string;
}
export interface Meal {
  id: string;
  name: string;
  items: Ingredient[];
  favorite: boolean;
}
export interface LogRow {
  id: string;
  day: string;
  meal: "breakfast" | "lunch" | "dinner" | "snack";
  food_id: string | null;
  name: string;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}
export interface CardioRow {
  id: string;
  day: string;
  kind: CardioKind;
  minutes: number;
  distance_km: number | null;
  intensity: Intensity;
  kcal: number;
  note: string;
}
export interface DayBody {
  day: string;
  water_ml: number;
  creatine_g: number;
}

const n = <T extends object>(rows: T[], keys: (keyof T)[]) =>
  rows.map((r) => {
    const o = { ...r } as Record<keyof T, unknown>;
    for (const k of keys) if (o[k] != null) o[k] = Number(o[k]);
    return o as T;
  });

export const useProfile = () =>
  useQuery({
    queryKey: ["nprofile"],
    queryFn: async () => {
      const p = must(await supabase.from("nutrition_profile").select("*").single()) as Profile;
      const w = must(await supabase.from("body_weights").select("kg").order("day", { ascending: false }).limit(1)) as {
        kg: number;
      }[];
      return {
        ...p,
        height_cm: p.height_cm == null ? null : Number(p.height_cm),
        activity: Number(p.activity),
        rate_kg_week: Number(p.rate_kg_week),
        protein_per_kg: Number(p.protein_per_kg),
        creatine_goal_g: Number(p.creatine_goal_g),
        weight_kg: w[0] ? Number(w[0].kg) : p.weight_kg == null ? null : Number(p.weight_kg),
      } as Profile;
    },
  });

export const useFoods = () =>
  useQuery({
    queryKey: ["foods"],
    queryFn: async () =>
      n(
        must(
          await supabase
            .from("foods")
            .select(
              "id, name, kcal, protein, carbs, fat, barcode, source, unit, servings, favorite, estimate, note, recipe, steps, makes, minutes",
            )
            .order("name"),
        ) as Food[],
        ["kcal", "protein", "carbs", "fat"],
      ).map((f) => ({ ...f, servings: (f.servings ?? []).map((s) => ({ name: s.name, g: Number(s.g) })) })),
  });

/** Your recipes with their photos (kept out of the food list, which loads on every page). */
export const useRecipes = () =>
  useQuery({
    queryKey: ["foods", "recipes"],
    queryFn: async () =>
      n(
        must(
          await supabase
            .from("foods")
            .select(
              "id, name, kcal, protein, carbs, fat, barcode, source, unit, servings, favorite, estimate, note, recipe, steps, makes, minutes, photo",
            )
            .not("recipe", "is", null)
            .order("name"),
        ) as Food[],
        ["kcal", "protein", "carbs", "fat"],
      ).map((f) => ({ ...f, servings: (f.servings ?? []).map((s) => ({ name: s.name, g: Number(s.g) })) })),
  });

export const useMeals = () =>
  useQuery({
    queryKey: ["meals"],
    queryFn: async () =>
      must(
        await supabase
          .from("meals")
          .select("id, name, items, favorite")
          .order("favorite", { ascending: false })
          .order("name"),
      ) as Meal[],
  });

/** Foods used lately, newest first, each once. */
export const useRecentFoods = () =>
  useQuery({
    queryKey: ["foodlog", "recent"],
    queryFn: async () => {
      const rows = must(
        await supabase
          .from("food_log")
          .select("food_id, grams, created_at")
          .not("food_id", "is", null)
          .order("created_at", { ascending: false })
          .limit(300),
      ) as { food_id: string; grams: number }[];
      const seen = new Map<string, number>();
      for (const r of rows) if (!seen.has(r.food_id)) seen.set(r.food_id, Number(r.grams));
      return [...seen.entries()].slice(0, 20).map(([food_id, grams]) => ({ food_id, grams }));
    },
  });

export const useFoodLog = (from: string, to = from) =>
  useQuery({
    queryKey: ["foodlog", from, to],
    queryFn: async () =>
      n(
        must(
          await supabase.from("food_log").select("*").gte("day", from).lte("day", to).order("created_at"),
        ) as LogRow[],
        ["grams", "kcal", "protein", "carbs", "fat"],
      ),
  });

export const useCardio = (days = 60) =>
  useQuery({
    queryKey: ["cardio", days],
    queryFn: async () => {
      const since = iso(new Date(Date.now() - days * 864e5));
      return n(
        must(
          await supabase
            .from("cardio")
            .select("*")
            .gte("day", since)
            .order("day", { ascending: false })
            .order("created_at", { ascending: false }),
        ) as CardioRow[],
        ["minutes", "distance_km"],
      );
    },
  });

export const useWeights = (days = 120) =>
  useQuery({
    queryKey: ["weights", days],
    queryFn: async () => {
      const since = iso(new Date(Date.now() - days * 864e5));
      return n(
        must(await supabase.from("body_weights").select("day, kg").gte("day", since).order("day")) as {
          day: string;
          kg: number;
        }[],
        ["kg"],
      );
    },
  });

export const useDayBody = (day: string) =>
  useQuery({
    queryKey: ["daybody", day],
    queryFn: async () => {
      const r = (
        must(await supabase.from("checkins").select("day, water_ml, creatine_g").eq("day", day)) as DayBody[]
      )[0];
      return r ? { ...r, creatine_g: Number(r.creatine_g) } : { day, water_ml: 0, creatine_g: 0 };
    },
  });

export function useBodyActions() {
  const qc = useQueryClient();
  const refresh = (...keys: string[]) => keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  return {
    // Water, creatine and food go through the offline queue: they show at once and reach the database
    // as soon as there's a connection (the gym, a café with no signal).
    async setDay(day: string, patch: Partial<DayBody>) {
      qc.setQueryData<DayBody>(["daybody", day], (d) => ({ ...(d ?? { day, water_ml: 0, creatine_g: 0 }), ...patch }));
      enqueue({ table: "checkins", row: { day, ...patch }, mode: "upsert", conflict: "day" });
    },
    async log(row: Omit<LogRow, "id">) {
      await this.logMany([row]);
    },
    async logMany(rows: Omit<LogRow, "id">[]) {
      const withIds = rows.map((r) => ({ id: crypto.randomUUID(), ...r }));
      for (const r of withIds) {
        qc.setQueryData<LogRow[]>(["foodlog", r.day, r.day], (l) => [...(l ?? []), r]);
        enqueue({ table: "food_log", row: r, mode: "upsert" });
      }
      qc.invalidateQueries({ queryKey: ["foodlog", "recent"] });
    },
    async updateLog(id: string, patch: Partial<LogRow>) {
      must(await supabase.from("food_log").update(patch).eq("id", id));
      refresh("foodlog");
    },
    async unlog(id: string) {
      qc.setQueriesData<LogRow[]>({ queryKey: ["foodlog"] }, (l) =>
        Array.isArray(l) ? l.filter((x) => x.id !== id) : l,
      );
      enqueue({ table: "food_log", row: { id }, mode: "delete" });
    },
    async saveFood(f: Partial<Food>): Promise<Food> {
      const row = {
        name: f.name?.trim(),
        kcal: f.kcal ?? 0,
        protein: f.protein ?? 0,
        carbs: f.carbs ?? 0,
        fat: f.fat ?? 0,
        barcode: f.barcode || null,
        source: f.source ?? "mine",
        unit: f.unit ?? "g",
        servings: (f.servings ?? []).filter((s) => s.name.trim() && s.g > 0),
        favorite: f.favorite ?? false,
        estimate: f.estimate ?? false,
        note: f.note ?? "",
        recipe: f.recipe?.length ? f.recipe : null,
        ...(f.steps !== undefined ? { steps: f.steps } : {}),
        ...(f.makes !== undefined ? { makes: f.makes || null } : {}),
        ...(f.minutes !== undefined ? { minutes: f.minutes || null } : {}),
        ...(f.photo !== undefined ? { photo: f.photo } : {}),
      };
      const q = f.id ? supabase.from("foods").update(row).eq("id", f.id) : supabase.from("foods").insert(row);
      const res = await q.select().single();
      if (res.error?.code === "23505")
        throw new Error(
          res.error.message.includes("barcode")
            ? "A food with this barcode is already in your library."
            : "A food with this name is already in your library.",
        );
      const r = must(res) as Food;
      refresh("foods");
      return { ...r, kcal: Number(r.kcal), protein: Number(r.protein), carbs: Number(r.carbs), fat: Number(r.fat) };
    },
    async favorite(id: string, on: boolean) {
      must(await supabase.from("foods").update({ favorite: on }).eq("id", id));
      refresh("foods");
    },
    async saveMeal(m: Partial<Meal>) {
      const row = { name: m.name?.trim(), items: m.items, favorite: m.favorite ?? false };
      must(m.id ? await supabase.from("meals").update(row).eq("id", m.id) : await supabase.from("meals").insert(row));
      refresh("meals");
    },
    async removeMeal(id: string) {
      must(await supabase.from("meals").delete().eq("id", id));
      refresh("meals");
    },
    async removeFood(id: string) {
      must(await supabase.from("foods").delete().eq("id", id));
      refresh("foods");
    },
    async saveProfile(p: Partial<Profile>) {
      const { weight_kg, ...rest } = p;
      must(
        await supabase
          .from("nutrition_profile")
          .update({ ...rest, weight_kg })
          .eq("id", true),
      );
      refresh("nprofile");
    },
    async weigh(day: string, kg: number) {
      must(await supabase.from("body_weights").upsert({ day, kg }, { onConflict: "day" }));
      refresh("weights", "nprofile");
    },
    async unweigh(day: string) {
      must(await supabase.from("body_weights").delete().eq("day", day));
      refresh("weights", "nprofile");
    },
    async cardio(row: Omit<CardioRow, "id">, id?: string) {
      must(id ? await supabase.from("cardio").update(row).eq("id", id) : await supabase.from("cardio").insert(row));
      refresh("cardio");
    },
    async uncardio(id: string) {
      must(await supabase.from("cardio").delete().eq("id", id));
      refresh("cardio");
    },
  };
}

import { useQuery } from "@tanstack/react-query";
import { must, supabase } from "@/lib/supabase";

/** One exercise. The library's come from free-exercise-db (public domain); yours start with "my-". */
export interface Exercise {
  id: string;
  name: string;
  equipment: string;
  muscles: string[];
  secondary: string[];
  level: string;
  category: string;
  steps: string[];
  images: string[];
  mine?: boolean;
  photo?: string;
  notes?: string;
}

interface Raw {
  id: string;
  n: string;
  e: string;
  m: string[];
  s: string[];
  l: string;
  c: string;
  p: string[];
}

const CDN = "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/";
export const imageUrl = (p: string) => CDN + p;

export const MUSCLES = [
  "chest",
  "shoulders",
  "triceps",
  "biceps",
  "lats",
  "middle back",
  "lower back",
  "traps",
  "abdominals",
  "quadriceps",
  "hamstrings",
  "glutes",
  "calves",
  "forearms",
  "adductors",
  "abductors",
  "neck",
];
export const EQUIPMENT = [
  "barbell",
  "dumbbell",
  "machine",
  "cable",
  "bodyweight",
  "kettlebell",
  "ez bar",
  "bands",
  "medicine ball",
  "exercise ball",
  "foam roll",
  "other",
];
const LEVEL: Record<string, string> = { b: "beginner", i: "intermediate", e: "expert" };

let cache: Promise<Exercise[]> | null = null;
function loadLibrary(): Promise<Exercise[]> {
  cache ??= fetch("/exercises.json")
    .then((r) => r.json())
    .then((rows: Raw[]) =>
      rows.map((r) => ({
        id: r.id,
        name: r.n,
        equipment: r.e,
        muscles: r.m,
        secondary: r.s,
        level: LEVEL[r.l] ?? r.l,
        category: r.c,
        steps: [], // the how-to text loads only when an exercise is opened (useSteps)
        images: r.p,
      })),
    );
  return cache;
}

// The how-to steps are most of the list's weight, so they live in their own file, fetched on first open.
let steps: Promise<Record<string, string[]>> | null = null;
export function useSteps(id: string, mine = false) {
  return useQuery({
    queryKey: ["exercise-steps", id],
    staleTime: Infinity,
    enabled: !mine,
    queryFn: async () => {
      steps ??= fetch("/exercise-steps.json").then((r) => r.json());
      return (await steps)[id] ?? [];
    },
  });
}

interface CustomRow {
  id: string;
  name: string;
  equipment: string;
  muscles: string[];
  secondary: string[];
  notes: string;
  photo: string;
}

/** Library plus your own, yours first. `byId` finds any of them. */
export function useExercises() {
  return useQuery({
    queryKey: ["exercises"],
    staleTime: Infinity,
    queryFn: async () => {
      const [lib, mine] = await Promise.all([
        loadLibrary(),
        supabase
          .from("custom_exercises")
          .select("*")
          .order("name")
          .then((r) => must(r) as CustomRow[]),
      ]);
      const own: Exercise[] = mine.map((c) => ({
        id: c.id,
        name: c.name,
        equipment: c.equipment,
        muscles: c.muscles,
        secondary: c.secondary,
        level: "",
        category: "strength",
        steps: [],
        images: [],
        mine: true,
        photo: c.photo,
        notes: c.notes,
      }));
      const all = [...own, ...lib];
      return { all, byId: Object.fromEntries(all.map((e) => [e.id, e])) as Record<string, Exercise> };
    },
  });
}

export function search(list: Exercise[], q: string, muscle: string, equipment: string): Exercise[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter(
    (e) =>
      (!muscle || e.muscles.includes(muscle)) &&
      (!equipment || e.equipment === equipment) &&
      words.every((w) => e.name.toLowerCase().includes(w)),
  );
}

export const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

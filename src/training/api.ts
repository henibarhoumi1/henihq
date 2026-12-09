import { useQuery } from "@tanstack/react-query";
import { must, supabase } from "@/lib/supabase";
import type { LoggedSet, PlanItem } from "./model";

export interface Workout {
  id: string;
  name: string;
  note: string;
  items: PlanItem[];
  position: number;
  archived: boolean;
}
export interface Session {
  id: string;
  workout_id: string | null;
  name: string;
  plan: PlanItem[];
  started_at: string;
  ended_at: string | null;
  feel: number | null;
  note: string;
  kcal: number | null;
}

const numSets = (rows: LoggedSet[]) => rows.map((r) => ({ ...r, weight: Number(r.weight) }));

export const useWorkouts = () =>
  useQuery({
    queryKey: ["workouts"],
    queryFn: async () =>
      must(
        await supabase.from("workouts").select("*").eq("archived", false).order("position").order("created_at"),
      ) as Workout[],
  });

export const useSessions = (limit = 30) =>
  useQuery({
    queryKey: ["sessions", limit],
    queryFn: async () =>
      must(
        await supabase.from("sessions").select("*").order("started_at", { ascending: false }).limit(limit),
      ) as Session[],
  });

/** Sets of the last N sessions, for history, records and "last time". */
export const useRecentSets = (days = 120) =>
  useQuery({
    queryKey: ["sets", days],
    queryFn: async () => {
      const since = new Date(Date.now() - days * 864e5).toISOString();
      return numSets(
        must(
          await supabase
            .from("session_sets")
            .select("*")
            .gte("done_at", since)
            .order("done_at", { ascending: false })
            .limit(5000),
        ) as LoggedSet[],
      );
    },
  });

export const useExerciseSets = (ex: string | null) =>
  useQuery({
    enabled: !!ex,
    queryKey: ["ex-sets", ex],
    queryFn: async () =>
      numSets(
        must(
          await supabase
            .from("session_sets")
            .select("*")
            .eq("ex", ex!)
            .order("done_at", { ascending: false })
            .limit(500),
        ) as LoggedSet[],
      ),
  });

/** Best estimate per exercise from everything before a moment. */
export async function bestsBefore(exs: string[], before: string): Promise<Record<string, number>> {
  if (!exs.length) return {};
  const rows = numSets(
    must(
      await supabase
        .from("session_sets")
        .select("ex, weight, reps, kind")
        .in("ex", exs)
        .lt("done_at", before)
        .eq("kind", "work")
        .limit(5000),
    ) as LoggedSet[],
  );
  const out: Record<string, number> = {};
  for (const r of rows) {
    const e = r.reps === 1 ? r.weight : r.weight * (1 + r.reps / 30);
    if (e > (out[r.ex] ?? 0)) out[r.ex] = Math.round(e * 10) / 10;
  }
  return out;
}

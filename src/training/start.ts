import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { enqueue } from "@/lib/queue";
import type { Workout } from "./api";

export function useStart() {
  const nav = useNavigate();
  const qc = useQueryClient();
  return (w: Workout | null) => {
    const id = crypto.randomUUID();
    const row = {
      id,
      workout_id: w?.id ?? null,
      name: w?.name ?? "Free session",
      plan: w?.items ?? [],
      started_at: new Date().toISOString(),
    };
    try {
      localStorage.setItem(`hq.session.${id}`, JSON.stringify({ session: row, sets: [], at: 0 }));
    } catch {
      /* storage off */
    }
    enqueue({ table: "sessions", row, mode: "upsert" });
    qc.invalidateQueries({ queryKey: ["sessions"] });
    nav(`/training/s/${id}`);
  };
}

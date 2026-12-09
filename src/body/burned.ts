import { useMemo } from "react";
import { iso } from "@/lib/money";
import { useSessions } from "@/training/api";
import { minutesBetween } from "@/training/model";
import { useCardio } from "./api";
import { liftingKcal } from "./model";

/** Calories burned on a day: cardio logged plus weight sessions. */
export function useBurned(day: string, kg: number | null) {
  const cardio = useCardio(30).data ?? [];
  const sessions = useSessions(60).data ?? [];
  return useMemo(() => {
    const c = cardio.filter((x) => x.day === day);
    const s = sessions.filter((x) => iso(new Date(x.started_at)) === day && x.ended_at);
    const lift = s.reduce(
      (t, x) => t + (x.kcal ?? (kg ? liftingKcal(kg, minutesBetween(x.started_at, x.ended_at)) : 0)),
      0,
    );
    return { cardio: c, sessions: s, total: c.reduce((t, x) => t + x.kcal, 0) + lift, lift };
  }, [cardio, sessions, day, kg]);
}

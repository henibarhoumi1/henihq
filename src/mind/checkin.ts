import { useQueryClient } from "@tanstack/react-query";
import { must, supabase } from "@/lib/supabase";
import type { Checkin } from "./model";

export function useCheckinSave() {
  const qc = useQueryClient();
  return async (day: string, patch: Partial<Checkin>) => {
    must(await supabase.from("checkins").upsert({ day, ...patch }, { onConflict: "day" }));
    qc.invalidateQueries({ queryKey: ["checkins"] });
  };
}


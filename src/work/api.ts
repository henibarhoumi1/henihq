import { useQuery } from "@tanstack/react-query";
import { must, supabase } from "@/lib/supabase";
import type { Lead } from "./model";

export interface Template {
  id: string;
  name: string;
  body: string;
  position: number;
}

export const useLeads = () =>
  useQuery({
    queryKey: ["leads"],
    queryFn: async () =>
      (
        must(await supabase.from("leads").select("*").order("updated_at", { ascending: false }).limit(1000)) as Lead[]
      ).map((l) => ({ ...l, value: l.value == null ? null : Number(l.value) })),
  });

export const useTemplates = () =>
  useQuery({
    queryKey: ["templates"],
    queryFn: async () => must(await supabase.from("message_templates").select("*").order("position")) as Template[],
  });

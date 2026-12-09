import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { must, supabase } from "./supabase";
import { toast } from "@/components/Toast";
import type { Account, Bucket, Entry } from "./money";

export interface Category {
  id: string;
  name: string;
  kind: "in" | "out";
  position: number;
}
export interface Settings {
  base_currency: string;
  fx: Record<string, number>;
  safe_buffer: number;
  habits: { key: string; name: string; unit: string; sealed?: boolean }[];
  tax_pct: number;
  emergency_months: number;
  /** Look and menu choices: which optional sections show, quiet hours for notifications. */
  ui: { work?: boolean };
}
export interface Goal {
  id: string;
  title: string;
  target: number;
  target_on: string | null;
  auto_pct: number;
  note: string;
  archived: boolean;
  position: number;
}
export interface GoalMove {
  id: string;
  goal_id: string;
  amount: number;
  on_date: string;
  note: string;
}
export interface Scenario {
  id: string;
  name: string;
  income: number;
  buckets: Bucket[];
  position: number;
}
export interface Contact {
  id: string;
  name: string;
  company: string;
  tags: string[];
  role: string;
  email: string;
  phone: string;
  instagram: string;
  city: string;
  address: string;
  tax_id: string;
  notes: string;
  keep_in_touch_days: number | null;
  last_contact_on: string | null;
  birthday: string | null;
  day_rate: number | null;
  how_met: string;
}
export interface Recurring {
  id: string;
  title: string;
  kind: "in" | "out";
  amount: number;
  currency: string;
  account_id: string | null;
  category_id: string | null;
  hat: Entry["hat"];
  every: "week" | "month" | "year";
  next_on: string;
  active: boolean;
  subscription: boolean;
  cancel_by: string | null;
  note: string;
  icon?: string;
}

const num = <T extends object>(rows: T[], keys: (keyof T)[]) =>
  rows.map((r) => {
    const o = { ...r };
    for (const k of keys) if (o[k] != null) (o as Record<keyof T, unknown>)[k] = Number(o[k]);
    return o;
  });

export const useSettings = () =>
  useQuery({
    queryKey: ["settings"],
    queryFn: async () => {
      const s = must(await supabase.from("settings").select("*").single()) as Settings;
      return {
        ...s,
        safe_buffer: Number(s.safe_buffer),
        tax_pct: Number(s.tax_pct ?? 20),
        emergency_months: Number(s.emergency_months ?? 6),
        ui: s.ui ?? {},
      };
    },
  });

export const useAccounts = () =>
  useQuery({
    queryKey: ["accounts"],
    queryFn: async () =>
      num(must(await supabase.from("accounts").select("*").order("position").order("created_at")) as Account[], [
        "opening_balance",
      ]),
  });

export const useBalances = () =>
  useQuery({
    queryKey: ["balances"],
    queryFn: async () => {
      const rows = must(await supabase.rpc("account_balances")) as { account_id: string; balance: number }[];
      return Object.fromEntries(rows.map((r) => [r.account_id, Number(r.balance)])) as Record<string, number>;
    },
  });

export const useCategories = () =>
  useQuery({
    queryKey: ["categories"],
    queryFn: async () =>
      must(await supabase.from("categories").select("*").order("kind").order("position")) as Category[],
  });

/** Entries dated in a range (done date, or due date when planned), plus every planned one. */
export const useEntries = (from: string, to: string) =>
  useQuery({
    queryKey: ["entries", from, to],
    queryFn: async () => {
      const rows = must(
        await supabase
          .from("entries")
          .select("*")
          .or(`and(done_on.gte.${from},done_on.lte.${to}),status.eq.planned`)
          .order("done_on", { ascending: false, nullsFirst: true })
          .limit(2000),
      ) as Entry[];
      return num(rows, ["amount", "rate_to_tnd", "to_amount"]);
    },
  });

export const useYearEntries = (year: number) => useEntries(`${year}-01-01`, `${year}-12-31`);

export const useGoals = () =>
  useQuery({
    queryKey: ["goals"],
    queryFn: async () => {
      const goals = num(
        must(await supabase.from("goals").select("*").eq("archived", false).order("position")) as Goal[],
        ["target", "auto_pct"],
      );
      const moves = num(must(await supabase.from("goal_moves").select("*").order("on_date")) as GoalMove[], ["amount"]);
      return { goals, moves };
    },
  });

export const useScenarios = () =>
  useQuery({
    queryKey: ["split"],
    queryFn: async () =>
      num(must(await supabase.from("split_scenarios").select("*").order("position")) as Scenario[], ["income"]),
  });

export const useContacts = () =>
  useQuery({
    queryKey: ["contacts"],
    queryFn: async () => must(await supabase.from("contacts").select("*").order("name")) as Contact[],
  });

export const useRecurring = () =>
  useQuery({
    queryKey: ["recurring"],
    queryFn: async () =>
      num(must(await supabase.from("recurring").select("*").eq("active", true).order("next_on")) as Recurring[], [
        "amount",
      ]),
  });

/** Save (insert or update) a row. Money tables refresh everything money-related; others just themselves. */
export function useSave(table: string, keys?: string[]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (row: Record<string, unknown>) => {
      const q = row.id
        ? supabase
            .from(table)
            .update(row)
            .eq("id", row.id as string)
            .select()
            .single()
        : supabase.from(table).insert(row).select().single();
      return must(await q) as Record<string, unknown>;
    },
    onSuccess: () => {
      if (keys) keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      else qc.invalidateQueries();
      toast("Saved");
    },
    onError: (e) => toast((e as Error).message, "err"),
  });
}

export function useRemove(table: string, keys?: string[]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      must(await supabase.from(table).delete().eq("id", id));
    },
    onSuccess: () => {
      if (keys) keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      else qc.invalidateQueries();
      toast("Deleted");
    },
    onError: (e) => toast((e as Error).message, "err"),
  });
}

/** Every row of a simple table, newest first unless told otherwise. */
export function useRows<T>(table: string, order = "created_at", ascending = false) {
  return useQuery({
    queryKey: [table],
    queryFn: async () => must(await supabase.from(table).select("*").order(order, { ascending }).limit(2000)) as T[],
  });
}

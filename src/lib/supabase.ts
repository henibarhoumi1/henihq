import { createClient } from "@supabase/supabase-js";

// HQ's own project. Both values are public by design (they ship to every browser); build variables override them.
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || "https://fbkocnopyalltlluddvv.supabase.co";
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || "sb_publishable_nVkIPEP8Haoei4KHD1YHdQ_MSPKSSN9";

export const configured = Boolean(url && key);

// The anon key is public by design: every rule lives in the database.
export const supabase = createClient(url ?? "https://not-configured.supabase.co", key ?? "not-configured", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** Throws the database's error so React Query shows it. */
export function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

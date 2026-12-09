import { createClient } from "@supabase/supabase-js";

// HQ's own project. Both values are public by design (they ship to every browser); build variables override them.
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || "https://fbkocnopyalltlluddvv.supabase.co";
const key =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || "sb_publishable_nVkIPEP8Haoei4KHD1YHdQ_MSPKSSN9";

export const configured = Boolean(url && key);

// This device's trust token, given once the 6-digit code and the question are right. Sent with every
// request; the database refuses rows without it. Signing out keeps it, so the device stays trusted.
const DEVICE = "hq.device";
export function deviceToken(): string | null {
  try {
    return localStorage.getItem(DEVICE);
  } catch {
    return null;
  }
}
export function setDeviceToken(t: string | null) {
  try {
    t ? localStorage.setItem(DEVICE, t) : localStorage.removeItem(DEVICE);
  } catch {
    /* storage off */
  }
}
export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const what = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android phone"
        : /Mac/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "Windows PC"
            : "Device";
  const app = /CriOS|Chrome/.test(ua)
    ? "Chrome"
    : /Firefox|FxiOS/.test(ua)
      ? "Firefox"
      : /Safari/.test(ua)
        ? "Safari"
        : "browser";
  return `${what} · ${app}`;
}

const withDevice: typeof fetch = (input, init) => {
  const t = deviceToken();
  if (!t) return fetch(input, init);
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  headers.set("x-hq-device", t);
  return fetch(input, { ...init, headers });
};

// The anon key is public by design: every rule lives in the database. The session is kept on this device
// and refreshed by itself, so HQ stays signed in until you sign out.
export const supabase = createClient(url ?? "https://not-configured.supabase.co", key ?? "not-configured", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  global: { fetch: withDevice },
});

/** Throws the database's error so React Query shows it. */
export function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

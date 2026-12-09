// Opens instantly: what you saw last time is kept on this device and shown at once, while fresh data loads
// behind it. Photos, the vault and device details are never kept.
import { dehydrate, hydrate, type QueryClient } from "@tanstack/react-query";

const KEY = "hq.cache.v1";
const SKIP = new Set([
  "devices",
  "lock",
  "me",
  "suggest",
  "collision",
  "venture",
  "exercises",
  "shared-board",
  "invoices-due",
]);
const keep = (key: readonly unknown[]) => {
  const k = String(key[0]);
  if (SKIP.has(k) || k.startsWith("vault")) return false;
  if (k === "foods" && key[1] === "recipes") return false; // has photos
  return true;
};

export function restore(qc: QueryClient) {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const state = JSON.parse(raw);
    if (Date.now() - (state.at ?? 0) > 14 * 864e5) return void localStorage.removeItem(KEY);
    hydrate(qc, state.data);
  } catch {
    /* corrupt or storage off: start fresh */
  }
}

export function persist(qc: QueryClient) {
  let t: number | undefined;
  const save = () => {
    try {
      const data = dehydrate(qc, { shouldDehydrateQuery: (q) => q.state.status === "success" && keep(q.queryKey) });
      const json = JSON.stringify({ at: Date.now(), data });
      if (json.length < 3_500_000) localStorage.setItem(KEY, json);
    } catch {
      /* quota: skip this time */
    }
  };
  qc.getQueryCache().subscribe((e) => {
    if (e.type !== "updated" || e.action.type !== "success") return;
    // Written when the phone is idle, a few seconds after things settle: never while you scroll or type.
    window.clearTimeout(t);
    t = window.setTimeout(
      () => (typeof requestIdleCallback === "function" ? requestIdleCallback(save, { timeout: 5000 }) : save()),
      4000,
    );
  });
  window.addEventListener("pagehide", save);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) save();
  });
}

export function clearCache() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* */
  }
}

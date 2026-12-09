// Failures are never swallowed: each one is kept in Settings → Problems (and in this browser if the
// database can't be reached), so nothing breaks without you being able to see it.
import { deviceLabel, supabase } from "./supabase";
import { readJson, store } from "./store";

export interface Problem {
  at: string;
  place: string;
  message: string;
}
const LOCAL = "hq.problems";
const seen = new Map<string, number>();

/** Something failed. `place` says where, in plain words ("Saving a to-do"). */
export function report(place: string, err: unknown) {
  const message = (err instanceof Error ? err.message : typeof err === "string" ? err : JSON.stringify(err)).slice(
    0,
    1000,
  );
  if (!message || ignorable(message)) return;
  // The same failure over and over (a loop, a flaky screen) is kept once a minute.
  const key = place + "|" + message;
  const last = seen.get(key) ?? 0;
  if (Date.now() - last < 60_000) return;
  seen.set(key, Date.now());
  console.error(`[HQ] ${place}:`, err);
  const p: Problem = { at: new Date().toISOString(), place: place.slice(0, 120), message };
  store(LOCAL, JSON.stringify([p, ...readJson<Problem[]>(LOCAL, [])].slice(0, 30)));
  if (!navigator.onLine) return;
  void supabase
    .from("problems")
    .insert({ place: p.place, message, device: deviceLabel() })
    .then(({ error }) => {
      if (error) console.error("[HQ] couldn't keep a problem:", error.message); // kept in this browser above
    });
}

/** Problems kept in this browser (the ones the database didn't get). */
export const localProblems = () => readJson<Problem[]>(LOCAL, []);
export const clearLocalProblems = () => store(LOCAL, null);

// Offline and signed-out moments aren't problems: the app handles them on its own.
function ignorable(m: string) {
  return /Failed to fetch|NetworkError|Load failed|network connection was lost|JWT expired|AbortError|not_owner|Refresh Token/i.test(
    m,
  );
}

/** Catch what nothing else caught: a crashed screen or a promise nobody waited for. */
export function watchProblems() {
  addEventListener("error", (e) => report("Something on the page", e.error ?? e.message));
  addEventListener("unhandledrejection", (e) => report("Something in the background", e.reason));
}

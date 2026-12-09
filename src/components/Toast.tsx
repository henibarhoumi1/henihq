import { useEffect, useState } from "react";
import { onPending, pending } from "@/lib/queue";

// One quiet line at the bottom: "Saved", "Deleted", or what went wrong. Anything that fails without its own
// message lands here too, so nothing fails silently.
interface T {
  id: number;
  text: string;
  kind: "ok" | "err";
  undo?: () => void;
}
let next = 1;
const subs = new Set<(t: T) => void>();
export function toast(text: string, kind: "ok" | "err" = "ok", undo?: () => void) {
  const t = { id: next++, text, kind, undo };
  subs.forEach((f) => f(t));
}

const friendly = (m: string) =>
  /Failed to fetch|NetworkError|Load failed/i.test(m)
    ? "No connection. Nothing was saved; try again when you're back online."
    : /JWT|session|not_trusted|row-level security/i.test(m)
      ? "HQ needs you to sign in again on this device."
      : /duplicate key/i.test(m)
        ? "That already exists."
        : m.length > 160
          ? m.slice(0, 157) + "…"
          : m;

export function Toasts() {
  const [list, setList] = useState<T[]>([]);
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [waiting, setWaiting] = useState(pending());
  useEffect(() => onPending(setWaiting), []);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) {
      setSlow(false);
      return;
    }
    const t = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(t);
  }, [waiting]);
  useEffect(() => {
    const add = (t: T) => {
      setList((l) => [...l.slice(-2), t]);
      setTimeout(
        () => setList((l) => l.filter((x) => x.id !== t.id)),
        t.undo ? 6000 : t.text.startsWith("Offline") ? 3500 : t.kind === "err" ? 5000 : 2200,
      );
    };
    subs.add(add);
    const rej = (e: PromiseRejectionEvent) => {
      const m = (e.reason as Error)?.message ?? String(e.reason ?? "");
      if (m) toast(friendly(m), "err");
    };
    // Going offline gets one short, calm note, not a banner that stays.
    const note = () => toast("Offline. What you add is kept on the phone and sent when you're back.");
    const on = () => setOnline(true),
      off = () => {
        setOnline(false);
        note();
      };
    if (!navigator.onLine) setTimeout(note, 600);
    window.addEventListener("unhandledrejection", rej);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      subs.delete(add);
      window.removeEventListener("unhandledrejection", rej);
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {online && slow && waiting > 0 && (
        <div className="toast">
          Sending {waiting} change{waiting === 1 ? "" : "s"}…
        </div>
      )}
      {list.map((t) => (
        <div key={t.id} className={"toast " + t.kind}>
          <span>{t.text}</span>
          {t.undo && (
            <button
              type="button"
              onClick={() => {
                t.undo!();
                setList((l) => l.filter((x) => x.id !== t.id));
              }}
            >
              Undo
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

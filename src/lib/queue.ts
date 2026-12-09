// Writes that must survive a gym with no signal. Each one is kept on the phone until the database has
// it; rows carry their own ids, so sending one twice stores it once.
import { supabase } from "./supabase";
import { report } from "./report";
import { readJson, store } from "./store";

export interface Op {
  table: string;
  row: Record<string, unknown>;
  mode: "upsert" | "update" | "delete";
  conflict?: string;
}
const KEY = "hq.queue";
// Changes the database refused: kept, so you can look, send them again or let them go (Settings → Problems).
const FAILED = "hq.queue.failed";
export interface Failed extends Op {
  why: string;
  at: string;
}

const read = (): Op[] => readJson<Op[]>(KEY, []);
const write = (ops: Op[]) => store(KEY, JSON.stringify(ops));
export const failed = (): Failed[] => readJson<Failed[]>(FAILED, []);
const writeFailed = (f: Failed[]) => store(FAILED, f.length ? JSON.stringify(f) : null);

/** Send the refused changes again (after fixing what was wrong, or if it was a passing hiccup). */
export function retryFailed() {
  const f = failed();
  writeFailed([]);
  write([...read(), ...f.map(({ why: _w, at: _a, ...op }) => op)]);
  tell();
  return flush();
}
export function discardFailed() {
  writeFailed([]);
  tell();
}

let flushing: Promise<void> | null = null;
const listeners = new Set<(n: number) => void>();
const tell = () => {
  const n = read().length;
  listeners.forEach((f) => f(n));
  failedListeners.forEach((f) => f(failed().length));
};
const failedListeners = new Set<(n: number) => void>();
export function onFailed(f: (n: number) => void) {
  failedListeners.add(f);
  f(failed().length);
  return () => {
    failedListeners.delete(f);
  };
}

export function pending(): number {
  return read().length;
}
export function onPending(f: (n: number) => void) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}

export function enqueue(op: Op) {
  write([...read(), op]);
  tell();
  void flush();
}

export function flush(): Promise<void> {
  flushing ??= (async () => {
    try {
      let ops = read();
      let sent = 0;
      while (ops.length) {
        const op = ops[0];
        const q = supabase.from(op.table);
        const { error } =
          op.mode === "upsert"
            ? await q.upsert(op.row, { onConflict: op.conflict ?? "id" })
            : op.mode === "update"
              ? await q.update(op.row).eq("id", op.row.id as string)
              : await q.delete().eq("id", op.row.id as string);
        if (error) {
          // A rule or shape error will never pass: drop it rather than block everything behind it.
          if (/violates|invalid|permission|not_allowed/i.test(error.message)) {
            writeFailed([...failed(), { ...op, why: error.message, at: new Date().toISOString() }]);
            report(`Sending a saved change (${op.table})`, error.message);
          } else break;
        }
        ops = read().slice(1);
        write(ops);
        tell();
        sent++;
      }
      // Screens showing old numbers refresh once the phone's changes are in.
      if (sent && typeof window !== "undefined") window.dispatchEvent(new Event("hq:synced"));
    } catch {
      // offline: the changes stay on the phone and go next time
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void flush());
  setInterval(() => {
    if (read().length) void flush();
  }, 15000);
}

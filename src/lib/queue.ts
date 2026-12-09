// Writes that must survive a gym with no signal. Each one is kept on the phone until the database has
// it; rows carry their own ids, so sending one twice stores it once.
import { supabase } from "./supabase";

interface Op {
  table: string;
  row: Record<string, unknown>;
  mode: "upsert" | "update" | "delete";
  conflict?: string;
}
const KEY = "hq.queue";

function read(): Op[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}
function write(ops: Op[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ops));
  } catch {
    /* storage full or off */
  }
}

let flushing: Promise<void> | null = null;
const listeners = new Set<(n: number) => void>();
const tell = () => {
  const n = read().length;
  listeners.forEach((f) => f(n));
};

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
          if (/violates|invalid|permission|not_allowed/i.test(error.message))
            console.error("dropped", op.table, error.message);
          else break;
        }
        ops = read().slice(1);
        write(ops);
        tell();
      }
    } catch {
      /* offline: try again later */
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

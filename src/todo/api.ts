import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { enqueue } from "@/lib/queue";
import { must, supabase } from "@/lib/supabase";
import { addDays, isoDay } from "./parse";

export interface Task {
  id: string;
  title: string;
  note: string;
  kind: "task" | "event";
  day: string | null;
  at: string | null;
  minutes: number | null;
  remind: number | null;
  repeat: "" | "day" | "week" | "month";
  star: boolean;
  done: boolean;
  done_at: string | null;
  created_at: string;
}

// Open tasks and the last two weeks of done ones. Kept on the phone, so the list opens offline too.
export const useTasks = () =>
  useQuery({
    queryKey: ["tasks"],
    queryFn: async () => {
      const since = new Date(Date.now() - 14 * 864e5).toISOString();
      const rows = must(
        await supabase
          .from("tasks")
          .select("id, title, note, kind, day, at, minutes, remind, repeat, star, done, done_at, created_at")
          .or(`done.eq.false,done_at.gte.${since}`)
          .order("day", { ascending: true, nullsFirst: false })
          .order("at", { ascending: true, nullsFirst: true })
          .limit(1000),
      ) as Task[];
      return rows.map((t) => ({ ...t, at: t.at ? t.at.slice(0, 5) : null }));
    },
  });

const put = (qc: QueryClient, f: (l: Task[]) => Task[]) => qc.setQueryData<Task[]>(["tasks"], (l) => f(l ?? []));
const row = (t: Task) => ({
  id: t.id,
  title: t.title,
  note: t.note,
  kind: t.kind,
  day: t.day,
  at: t.at,
  minutes: t.minutes,
  remind: t.remind,
  repeat: t.repeat,
  star: t.star,
  done: t.done,
  done_at: t.done_at,
});

/** Changes show at once and are sent in the background; with no signal they wait and go when it's back. */
export function useTaskActions() {
  const qc = useQueryClient();
  return {
    add(p: Partial<Task> & { title: string }) {
      const t: Task = {
        id: crypto.randomUUID(),
        note: "",
        kind: "task",
        day: null,
        at: null,
        minutes: null,
        remind: p.at ? 10 : null,
        repeat: "",
        star: false,
        done: false,
        done_at: null,
        created_at: new Date().toISOString(),
        ...p,
      };
      put(qc, (l) => [...l, t]);
      enqueue({ table: "tasks", row: row(t), mode: "upsert" });
      return t;
    },
    save(t: Task) {
      put(qc, (l) => l.map((x) => (x.id === t.id ? t : x)));
      enqueue({ table: "tasks", row: row(t), mode: "upsert" });
    },
    toggle(t: Task) {
      const done = !t.done;
      const next = { ...t, done, done_at: done ? new Date().toISOString() : null };
      put(qc, (l) => l.map((x) => (x.id === t.id ? next : x)));
      enqueue({ table: "tasks", row: { id: t.id, done, done_at: next.done_at }, mode: "update" });
      // A repeating one comes back on its next date.
      if (done && t.repeat && t.day) {
        const day =
          t.repeat === "day"
            ? addDays(t.day, 1)
            : t.repeat === "week"
              ? addDays(t.day, 7)
              : (() => {
                  const [y, m, d] = t.day!.split("-").map(Number);
                  return isoDay(new Date(y, m, d));
                })();
        this.add({ ...t, id: crypto.randomUUID(), day, done: false, done_at: null });
      }
    },
    remove(t: Task) {
      put(qc, (l) => l.filter((x) => x.id !== t.id));
      enqueue({ table: "tasks", row: { id: t.id }, mode: "delete" });
    },
    restore(t: Task) {
      put(qc, (l) => [...l, t]);
      enqueue({ table: "tasks", row: row(t), mode: "upsert" });
    },
  };
}

export const todayIso = () => isoDay(new Date());
export const sortTasks = (a: Task, b: Task) =>
  (a.day ?? "9999") < (b.day ?? "9999")
    ? -1
    : (a.day ?? "9999") > (b.day ?? "9999")
      ? 1
      : (a.at ?? "99") < (b.at ?? "99")
        ? -1
        : (a.at ?? "99") > (b.at ?? "99")
          ? 1
          : Number(b.star) - Number(a.star);

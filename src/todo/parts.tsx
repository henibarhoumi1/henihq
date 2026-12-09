// The to-do pieces Today shows (quick add, rows, today's list). The full to-do page and the task editor
// load only when opened, so Today starts light.
import { lazy, Suspense, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/Icon";
import { toast } from "@/components/Toast";
import { sortTasks, todayIso, useTaskActions, useTasks, type Task } from "./api";
import { addDays, parseQuick } from "./parse";

const TaskSheet = lazy(() => import("./TodoPage").then((m) => ({ default: m.TaskSheet })));

export const dayName = (d: string, today: string) =>
  d === today
    ? "Today"
    : d === addDays(today, 1)
      ? "Tomorrow"
      : d === addDays(today, -1)
        ? "Yesterday"
        : new Date(d + "T00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });

/** Quick add that understands "tomorrow 15h" and "rdv lundi 9h". */
export function QuickAdd({ day, compact = false }: { day?: string; compact?: boolean }) {
  const act = useTaskActions();
  const [t, setT] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const p = t.trim() ? parseQuick(t) : null;
  return (
    <form
      className="quick-add"
      onSubmit={(e) => {
        e.preventDefault();
        if (!p) return;
        act.add({
          title: p.title,
          day: p.day ?? day ?? null,
          at: p.at,
          kind: p.kind,
          star: p.star,
          remind: p.at ? (p.kind === "event" ? 30 : 0) : null,
        });
        setT("");
        input.current?.focus();
      }}
    >
      <Icon name="plus" size={18} />
      <input
        ref={input}
        value={t}
        onChange={(e) => setT(e.target.value)}
        placeholder={compact ? "Add a to-do" : 'Add: "call Sami tomorrow 3pm", "rdv lundi 9h"'}
        aria-label="Add a to-do"
        enterKeyHint="done"
      />
      {p && (p.day || p.at) && (
        <span className="tag">
          {p.day ? dayName(p.day, todayIso()) : ""}
          {p.at ? ` ${p.at}` : ""}
        </span>
      )}
    </form>
  );
}

export function TaskRow({ t, onOpen }: { t: Task; onOpen: (t: Task) => void }) {
  const act = useTaskActions();
  const today = todayIso();
  const late = !t.done && t.day && t.day < today;
  return (
    <div className={"task" + (t.done ? " done" : "") + (t.kind === "event" ? " event" : "")}>
      <button
        type="button"
        className="tick"
        onClick={() => {
          act.toggle(t);
          if (!t.done) toast("Done", "ok", () => act.toggle({ ...t, done: true }));
        }}
        aria-label={t.done ? `Not done: ${t.title}` : `Done: ${t.title}`}
        aria-pressed={t.done}
      >
        {t.done && <Icon name="check" size={14} />}
      </button>
      <button type="button" className="task-main" onClick={() => onOpen(t)}>
        <span className="task-title">
          {t.star && <span style={{ color: "var(--lilac)" }}>★ </span>}
          {t.title}
        </span>
        {(t.at || late || t.remind != null || t.repeat) && (
          <span className="task-sub">
            {t.at && <span className={t.kind === "event" ? "tag" : ""}>{t.at}</span>}
            {late && <span style={{ color: "var(--danger)" }}>{dayName(t.day!, today)}</span>}
            {t.remind != null && <Icon name="clock" size={12} />}
            {t.repeat && <span>every {t.repeat}</span>}
          </span>
        )}
      </button>
    </div>
  );
}

/** Today's list, ready for the Today page and the top of Tools. */
export function TodayTasks({ limit = 6, onOpen }: { limit?: number; onOpen?: (t: Task) => void }) {
  const tasks = useTasks().data;
  const [edit, setEdit] = useState<Task | null>(null);
  const today = todayIso();
  const list = (tasks ?? []).filter((t) => !t.done && t.day && t.day <= today).sort(sortTasks);
  const doneToday = (tasks ?? []).filter((t) => t.done && t.done_at && t.done_at.slice(0, 10) === today).length;
  const next = (tasks ?? []).filter((t) => !t.done && t.day && t.day > today).sort(sortTasks)[0];
  const open = onOpen ?? setEdit;
  return (
    <div className="todo-today">
      <QuickAdd day={today} compact />
      {tasks === undefined && <div className="skeleton" style={{ height: 90 }} />}
      {list.slice(0, limit).map((t) => (
        <TaskRow key={t.id} t={t} onOpen={open} />
      ))}
      {tasks && list.length === 0 && (
        <p className="small" style={{ margin: "4px 2px" }}>
          {doneToday ? `All done: ${doneToday} today.` : "Nothing for today."}
          {next ? ` Next: ${next.title}, ${dayName(next.day!, today).toLowerCase()}.` : ""}
        </p>
      )}
      {list.length > limit && (
        <Link to="/todo" className="small" style={{ fontWeight: 600 }}>
          {list.length - limit} more
        </Link>
      )}
      {edit && (
        <Suspense fallback={null}>
          <TaskSheet t={edit} onClose={() => setEdit(null)} />
        </Suspense>
      )}
    </div>
  );
}

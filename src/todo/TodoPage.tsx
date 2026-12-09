import { useMemo, useState } from "react";
import { Confirm, Field, Seg, Sheet } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { toast } from "@/components/Toast";
import { sortTasks, todayIso, useTaskActions, useTasks, type Task } from "./api";
import { addDays } from "./parse";
import { dayName, QuickAdd, TaskRow } from "./parts";

const REMIND: [number | null, string][] = [
  [null, "No reminder"],
  [0, "At the time"],
  [10, "10 min before"],
  [30, "30 min before"],
  [60, "1 hour before"],
  [1440, "The day before"],
];

/** The to-do list and calendar: today, the days ahead, a month you can tap through. */
export function TodoPage() {
  const tasks = useTasks().data;
  const [view, setView] = useState<"list" | "week" | "month">("list");
  const [sel, setSel] = useState(todayIso());
  const [edit, setEdit] = useState<Task | null>(null);
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const today = todayIso();
  const open = (tasks ?? []).filter((t) => !t.done).sort(sortTasks);
  const byDay = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of open) if (t.day) m.set(t.day, [...(m.get(t.day) ?? []), t]);
    return m;
  }, [open]);
  const overdue = open.filter((t) => t.day && t.day < today);
  const someday = open.filter((t) => !t.day);
  const done = (tasks ?? [])
    .filter((t) => t.done)
    .sort((a, b) => ((b.done_at ?? "") > (a.done_at ?? "") ? 1 : -1))
    .slice(0, 15);
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const week = Array.from({ length: 7 }, (_, i) => addDays(sel, i - ((new Date(sel + "T00:00").getDay() + 6) % 7)));

  const Group = ({ title, items, day }: { title: string; items: Task[]; day?: string }) => (
    <section className="todo-group">
      <div className="todo-head">
        <b>{title}</b>
        {items.length > 0 && <span className="small">{items.length}</span>}
      </div>
      {items.map((t) => (
        <TaskRow key={t.id} t={t} onOpen={setEdit} />
      ))}
      {day && items.length === 0 && (
        <p className="small" style={{ margin: "2px 0 0" }}>
          Free.
        </p>
      )}
    </section>
  );

  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">
            {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
          </div>
          <h1 className="big">To-do</h1>
        </div>
        <Seg
          label="View"
          value={view}
          onChange={setView}
          options={[
            { id: "list", name: "List" },
            { id: "week", name: "Week" },
            { id: "month", name: "Month" },
          ]}
        />
      </div>
      <QuickAdd day={view === "list" ? undefined : sel} />
      {tasks === undefined ? (
        <div className="skeleton" style={{ height: 240 }} />
      ) : view === "list" ? (
        <div className="todo-cols">
          {overdue.length > 0 && <Group title="Late" items={overdue} />}
          <Group title="Today" items={byDay.get(today) ?? []} day={today} />
          <Group title="Tomorrow" items={byDay.get(addDays(today, 1)) ?? []} day={addDays(today, 1)} />
          {days
            .slice(2)
            .filter((d) => byDay.get(d)?.length)
            .map((d) => (
              <Group key={d} title={dayName(d, today)} items={byDay.get(d)!} />
            ))}
          {open.filter((t) => t.day && t.day > days[13]).length > 0 && (
            <Group title="Later" items={open.filter((t) => t.day && t.day > days[13])} />
          )}
          <Group title="Someday" items={someday} />
          {done.length > 0 && (
            <details className="todo-group">
              <summary className="todo-head">
                <b>Done lately</b>
                <span className="small">{done.length}</span>
              </summary>
              {done.map((t) => (
                <TaskRow key={t.id} t={t} onOpen={setEdit} />
              ))}
            </details>
          )}
        </div>
      ) : (
        <>
          {view === "week" ? (
            <div className="weekstrip">
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSel(addDays(sel, -7))}
                aria-label="Week before"
              >
                <Icon name="back" size={16} />
              </button>
              {week.map((d) => {
                const n = byDay.get(d)?.length ?? 0;
                return (
                  <button
                    key={d}
                    type="button"
                    className={"wday" + (d === sel ? " on" : "") + (d === today ? " today" : "")}
                    onClick={() => setSel(d)}
                  >
                    <span>{new Date(d + "T00:00").toLocaleDateString("en-GB", { weekday: "narrow" })}</span>
                    <b>{Number(d.slice(8))}</b>
                    <i>{n ? "•".repeat(Math.min(3, n)) : ""}</i>
                  </button>
                );
              })}
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSel(addDays(sel, 7))}
                aria-label="Week after"
              >
                <Icon name="chevron" size={16} />
              </button>
            </div>
          ) : (
            <div className="month">
              <div className="month-head">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                  aria-label="Month before"
                >
                  <Icon name="back" size={16} />
                </button>
                <b>{month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</b>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
                  aria-label="Month after"
                >
                  <Icon name="chevron" size={16} />
                </button>
              </div>
              <div className="month-grid">
                {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                  <span key={i} className="mh">
                    {d}
                  </span>
                ))}
                {Array.from({ length: (month.getDay() + 6) % 7 }, (_, i) => (
                  <span key={"e" + i} />
                ))}
                {Array.from({ length: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() }, (_, i) => {
                  const d = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`;
                  const items = byDay.get(d) ?? [];
                  return (
                    <button
                      key={d}
                      type="button"
                      className={"mday" + (d === sel ? " on" : "") + (d === today ? " today" : "")}
                      onClick={() => setSel(d)}
                    >
                      <b>{i + 1}</b>
                      {items.length > 0 && (
                        <i className={items.some((t) => t.kind === "event") ? "ev" : ""}>{items.length}</i>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <Group title={dayName(sel, today)} items={byDay.get(sel) ?? []} day={sel} />
        </>
      )}
      {edit && <TaskSheet t={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

export function TaskSheet({ t, onClose }: { t: Task; onClose: () => void }) {
  const act = useTaskActions();
  const [v, setV] = useState(t);
  const set = (p: Partial<Task>) => setV({ ...v, ...p });
  return (
    <Sheet
      title={v.kind === "event" ? "Meeting" : "To-do"}
      onClose={onClose}
      foot={
        <>
          <Confirm
            onConfirm={() => {
              act.remove(t);
              toast("Deleted", "ok", () => act.restore(t));
              onClose();
            }}
          />
          <button
            type="button"
            className="btn dark"
            disabled={!v.title.trim()}
            onClick={() => {
              act.save({ ...v, title: v.title.trim() });
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <Field label="What">
        <input className="input" value={v.title} onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <Seg
        label="Kind"
        value={v.kind}
        onChange={(kind) => set({ kind })}
        options={[
          { id: "task", name: "To-do" },
          { id: "event", name: "Meeting" },
        ]}
      />
      <div className="grid2">
        <Field label="Day">
          <input
            className="input"
            type="date"
            value={v.day ?? ""}
            onChange={(e) => set({ day: e.target.value || null })}
          />
        </Field>
        <Field label="Time">
          <input
            className="input"
            type="time"
            value={v.at ?? ""}
            onChange={(e) => set({ at: e.target.value || null, remind: v.remind ?? (e.target.value ? 0 : null) })}
          />
        </Field>
      </div>
      <div className="chips">
        {[
          ["Today", todayIso()],
          ["Tomorrow", addDays(todayIso(), 1)],
          ["Next week", addDays(todayIso(), 7)],
          ["Someday", ""],
        ].map(([n, d]) => (
          <button
            key={n}
            type="button"
            className={"chip" + ((v.day ?? "") === d ? " on" : "")}
            onClick={() => set({ day: d || null })}
          >
            {n}
          </button>
        ))}
      </div>
      <Field label="Remind me">
        <select
          className="input"
          value={v.remind == null ? "" : String(v.remind)}
          onChange={(e) => set({ remind: e.target.value === "" ? null : Number(e.target.value) })}
        >
          {REMIND.map(([m, n]) => (
            <option key={n} value={m == null ? "" : String(m)}>
              {n}
            </option>
          ))}
        </select>
      </Field>
      {v.remind != null && !v.day && (
        <p className="small" style={{ margin: 0 }}>
          Pick a day for the reminder.
        </p>
      )}
      {v.remind != null && v.day && !v.at && (
        <p className="small" style={{ margin: 0 }}>
          No time set: it reminds you at 9:00 that day.
        </p>
      )}
      <Seg
        label="Repeat"
        value={v.repeat}
        onChange={(repeat) => set({ repeat })}
        options={[
          { id: "", name: "Once" },
          { id: "day", name: "Daily" },
          { id: "week", name: "Weekly" },
          { id: "month", name: "Monthly" },
        ]}
      />
      <label className="check">
        <input type="checkbox" checked={v.star} onChange={(e) => set({ star: e.target.checked })} /> Important
      </label>
      <Field label="Note">
        <textarea className="input" rows={3} value={v.note} onChange={(e) => set({ note: e.target.value })} />
      </Field>
    </Sheet>
  );
}

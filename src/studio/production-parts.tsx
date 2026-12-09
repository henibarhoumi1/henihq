import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Sheet } from "@/components/Sheet";
import { useContacts, useCategories, useAccounts } from "@/lib/api";
import { fmt, iso } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import { type Check, type Crew, type Item, type Production } from "./production";

export function Checklist({
  title,
  items,
  onToggle,
  onAdd,
  onRemove,
}: {
  title: string;
  items: { x: Check; i: number }[];
  onToggle: (i: number) => void;
  onAdd: (t: string) => void;
  onRemove: (i: number) => void;
}) {
  const [t, setT] = useState("");
  const done = items.filter(({ x }) => x.done).length;
  return (
    <div>
      <div className="sec-head">
        <h2 className="sec">{title}</h2>
        <span className="label">
          {done} / {items.length}
        </span>
      </div>
      {items.map(({ x, i }) => (
        <div key={i} className="row" style={{ padding: "10px 0" }}>
          <label
            style={{
              display: "flex",
              gap: 10,
              alignItems: "center",
              flex: 1,
              opacity: x.done ? 0.5 : 1,
              textDecoration: x.done ? "line-through" : undefined,
            }}
          >
            <input
              type="checkbox"
              checked={x.done}
              onChange={() => onToggle(i)}
              style={{ width: 18, height: 18, accentColor: "#a996f7" }}
            />
            {x.text}
          </label>
          <button
            type="button"
            className="small"
            style={{ border: 0, background: "none", color: "var(--label)" }}
            onClick={() => onRemove(i)}
            aria-label={`Remove ${x.text}`}
          >
            ×
          </button>
        </div>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (t.trim()) {
            onAdd(t.trim());
            setT("");
          }
        }}
        style={{ display: "flex", gap: 8, paddingTop: 10 }}
      >
        <input
          className="input"
          value={t}
          onChange={(e) => setT(e.target.value)}
          placeholder="Add a step"
          aria-label={`Add to ${title}`}
        />
        <button className="btn">Add</button>
      </form>
    </div>
  );
}

export function Items({
  title,
  items,
  onChange,
  placeholder,
  numbered,
}: {
  title: string;
  items: Item[];
  onChange: (i: Item[]) => void;
  placeholder: string;
  numbered?: boolean;
}) {
  const [t, setT] = useState("");
  return (
    <div>
      <div className="sec-head">
        <h2 className="sec">{title}</h2>
        <span className="label">
          {items.filter((x) => x.done).length} / {items.length}
        </span>
      </div>
      {items.map((x, i) => (
        <div key={i} className="row" style={{ padding: "10px 0" }}>
          <label style={{ display: "flex", gap: 10, alignItems: "center", flex: 1, opacity: x.done ? 0.5 : 1 }}>
            <input
              type="checkbox"
              checked={x.done}
              onChange={() => onChange(items.map((y, j) => (j === i ? { ...y, done: !y.done } : y)))}
              style={{ width: 18, height: 18, accentColor: "#a996f7" }}
            />
            {numbered && <span className="label">{String(i + 1).padStart(2, "0")}</span>}
            <input
              value={x.text}
              onChange={(e) => onChange(items.map((y, j) => (j === i ? { ...y, text: e.target.value } : y)))}
              style={{ border: 0, outline: "none", flex: 1, background: "none", fontSize: 16 }}
              aria-label={`${title} ${i + 1}`}
            />
          </label>
          <span style={{ display: "flex", gap: 2 }}>
            {i > 0 && (
              <button
                type="button"
                className="small"
                style={{ border: 0, background: "none" }}
                onClick={() => {
                  const n = [...items];
                  [n[i - 1], n[i]] = [n[i], n[i - 1]];
                  onChange(n);
                }}
                aria-label="Move up"
              >
                ↑
              </button>
            )}
            <button
              type="button"
              className="small"
              style={{ border: 0, background: "none", color: "var(--label)" }}
              onClick={() => onChange(items.filter((_, j) => j !== i))}
              aria-label="Remove"
            >
              ×
            </button>
          </span>
        </div>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (t.trim()) {
            onChange([...items, { text: t.trim(), done: false }]);
            setT("");
          }
        }}
        style={{ display: "flex", gap: 8, paddingTop: 10 }}
      >
        <input
          className="input"
          value={t}
          onChange={(e) => setT(e.target.value)}
          placeholder={placeholder}
          aria-label={`Add to ${title}`}
        />
        <button className="btn">Add</button>
      </form>
    </div>
  );
}

export function Schedule({ p, change }: { p: Production; change: (x: Partial<Production>) => void }) {
  const [time, setTime] = useState("");
  const [text, setText] = useState("");
  return (
    <div>
      <div className="sec-head">
        <h2 className="sec">Day schedule</h2>
      </div>
      {p.schedule.map((s, i) => (
        <div key={i} className="row" style={{ padding: "10px 0" }}>
          <span className="num" style={{ width: 56, fontFamily: "var(--mono)", fontSize: 14 }}>
            {s.time}
          </span>
          <span style={{ flex: 1 }}>{s.text}</span>
          <button
            type="button"
            className="small"
            style={{ border: 0, background: "none", color: "var(--label)" }}
            onClick={() => change({ schedule: p.schedule.filter((_, j) => j !== i) })}
            aria-label="Remove"
          >
            ×
          </button>
        </div>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) {
            change({
              schedule: [...p.schedule, { time, text: text.trim() }].sort((a, b) => a.time.localeCompare(b.time)),
            });
            setTime("");
            setText("");
          }
        }}
        style={{ display: "flex", gap: 8, paddingTop: 10 }}
      >
        <input
          className="input num"
          style={{ width: 90 }}
          value={time}
          onChange={(e) => setTime(e.target.value)}
          placeholder="07:00"
          aria-label="Time"
        />
        <input
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="First set-up, rooftop"
          aria-label="What happens"
        />
        <button className="btn">Add</button>
      </form>
    </div>
  );
}

export function CrewList({
  p,
  change,
  onCosts,
}: {
  p: Production;
  change: (x: Partial<Production>) => void;
  onCosts: () => void;
}) {
  const contacts = useContacts().data ?? [];
  const set = (i: number, patch: Partial<Crew>) =>
    change({ crew: p.crew.map((m, j) => (j === i ? { ...m, ...patch } : m)) });
  return (
    <div>
      <div className="sec-head">
        <h2 className="sec">Crew</h2>
        {p.crew.length > 0 && (
          <button type="button" className="btn small line" onClick={onCosts}>
            Add costs to Money
          </button>
        )}
      </div>
      {p.crew.map((m, i) => (
        <div
          key={i}
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0,1.4fr) minmax(0,1fr) 90px 60px auto",
            gap: 8,
            alignItems: "center",
            padding: "10px 0",
            borderBottom: "1px solid var(--hair)",
          }}
        >
          <b style={{ fontSize: 14 }}>{m.name}</b>
          <input
            className="input"
            style={{ minHeight: 36 }}
            value={m.role}
            onChange={(e) => set(i, { role: e.target.value })}
            placeholder="Role"
            aria-label="Role"
          />
          <input
            className="input num"
            style={{ minHeight: 36 }}
            inputMode="decimal"
            value={m.rate || ""}
            onChange={(e) => set(i, { rate: Number(e.target.value) || 0 })}
            placeholder="Rate"
            aria-label="Day rate"
          />
          <input
            className="input num"
            style={{ minHeight: 36 }}
            inputMode="decimal"
            value={m.days}
            onChange={(e) => set(i, { days: Number(e.target.value) || 0 })}
            aria-label="Days"
          />
          <button
            type="button"
            className="small"
            style={{ border: 0, background: "none", color: "var(--label)" }}
            onClick={() => change({ crew: p.crew.filter((_, j) => j !== i) })}
            aria-label={`Remove ${m.name}`}
          >
            ×
          </button>
        </div>
      ))}
      <select
        className="input"
        style={{ marginTop: 10 }}
        value=""
        aria-label="Add crew from contacts"
        onChange={(e) => {
          const c = contacts.find((x) => x.id === e.target.value);
          if (!c) return;
          change({
            crew: [
              ...p.crew,
              { contact_id: c.id, name: c.name, role: c.role, rate: Number(c.day_rate) || 0, days: 1, phone: c.phone },
            ],
          });
        }}
      >
        <option value="">Add someone from Contacts…</option>
        {contacts
          .filter((c) => !p.crew.some((m) => m.contact_id === c.id))
          .sort((a, b) => Number(b.tags.includes("crew")) - Number(a.tags.includes("crew")))
          .map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.role ? ` · ${c.role}` : ""}
              {c.day_rate ? ` · ${c.day_rate}/day` : ""}
            </option>
          ))}
      </select>
      <p className="small">Rates come from each contact's day rate. Change them here for this job.</p>
    </div>
  );
}

export function CostsSheet({ p, onClose }: { p: Production; onClose: () => void }) {
  const cats = useCategories().data ?? [];
  const accounts = useAccounts().data ?? [];
  const qc = useQueryClient();
  const [msg, setMsg] = useState("");
  const due = p.shoot_on ?? iso(new Date());
  async function add() {
    const cat = cats.find((c) => c.kind === "out" && c.name === "Crew & freelancers")?.id ?? null;
    const rows = p.crew
      .filter((m) => m.rate * m.days > 0)
      .map((m) => ({
        kind: "out",
        status: "planned",
        title: `${m.name} · ${p.title}`,
        amount: m.rate * m.days,
        currency: p.currency,
        account_id: accounts[0]?.id ?? null,
        category_id: cat,
        hat: p.hat,
        contact_id: m.contact_id,
        due_on: due,
      }));
    must(await supabase.from("entries").insert(rows));
    qc.invalidateQueries();
    setMsg(`${rows.length} payments planned for ${due}. They're in Money as bills to come.`);
  }
  return (
    <Sheet
      title="Crew costs"
      onClose={onClose}
      foot={
        !msg ? (
          <button type="button" className="btn dark" onClick={add}>
            Add {p.crew.length} payments
          </button>
        ) : (
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
        )
      }
    >
      <p>
        Each crew member becomes a planned payment in Money, due on the shoot day, so "safe to spend" already counts it.
      </p>
      {p.crew.map((m, i) => (
        <div key={i} className="row">
          <span>
            {m.name} · {m.days} day{m.days === 1 ? "" : "s"}
          </span>
          <b className="num">
            {fmt(m.rate * m.days)} {p.currency}
          </b>
        </div>
      ))}
      {msg && (
        <p className="small" role="status">
          {msg}
        </p>
      )}
    </Sheet>
  );
}

/** Printed with "Call sheet": only this shows on paper. */
export function CallSheet({ p, client }: { p: Production; client: string }) {
  return (
    <article className="print-only" style={{ display: "none", fontSize: 12 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          borderBottom: "1px solid var(--line)",
          paddingBottom: 10,
        }}
      >
        <div>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{p.title}</div>
          <div>{client}</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontWeight: 700 }}>Call sheet</div>
          <div>
            {p.shoot_on
              ? new Date(p.shoot_on + "T00:00").toLocaleDateString("en-GB", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })
              : ""}
          </div>
          <div>Call {p.call_time}</div>
        </div>
      </div>
      <p>
        <b>Location</b> {p.location}
      </p>
      <h3>Schedule</h3>
      {p.schedule.map((s, i) => (
        <div key={i}>
          {s.time} — {s.text}
        </div>
      ))}
      <h3>Crew</h3>
      {p.crew.map((m, i) => (
        <div key={i}>
          {m.name} · {m.role} · {m.phone}
        </div>
      ))}
      <h3>Shots</h3>
      {p.shots.map((s, i) => (
        <div key={i}>
          {i + 1}. {s.text}
        </div>
      ))}
      <p style={{ marginTop: 20 }}>Producer: Heni Barhoumi · +216 26 191 555</p>
      <style>{`@media print { .print-only { display: block !important; } }`}</style>
    </article>
  );
}

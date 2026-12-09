import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Confirm, Field, Seg, Sheet } from "@/components/Sheet";
import { useContacts, useCategories, useAccounts } from "@/lib/api";
import { fmt, HATS, iso } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import { createBoard } from "./BoardsPage";
import { createPage } from "./PagesPage";
import {
  crewCost,
  PHASES,
  PKINDS,
  progress,
  startingChecklist,
  type Check,
  type Crew,
  type Item,
  type Phase,
  type PKind,
  type Production,
} from "./production";

export const useProductions = () =>
  useQuery({
    queryKey: ["productions"],
    queryFn: async () =>
      (
        must(
          await supabase
            .from("productions")
            .select("*")
            .order("shoot_on", { ascending: true, nullsFirst: false })
            .limit(500),
        ) as Production[]
      ).map((p) => ({
        ...p,
        fee: p.fee == null ? null : Number(p.fee),
        budget: p.budget == null ? null : Number(p.budget),
      })),
  });

const when = (d: string | null) =>
  d ? new Date(d + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";

export function ProductionsPage() {
  const list = useProductions().data ?? [];
  const contacts = useContacts().data ?? [];
  const [adding, setAdding] = useState(false);
  const live = list.filter((p) => p.phase !== "delivered");
  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Work</div>
          <h1 className="big">Productions</h1>
          <p className="lede">Reels, films, shoots and campaigns, from the first idea to delivery.</p>
        </div>
        <button type="button" className="btn dark" onClick={() => setAdding(true)}>
          New production
        </button>
      </div>
      <div
        style={{
          display: "grid",
          gridAutoFlow: "column",
          gridAutoColumns: "minmax(230px, 1fr)",
          gap: 14,
          overflowX: "auto",
          paddingBottom: 8,
        }}
      >
        {PHASES.map((ph) => {
          const col = list.filter((p) => p.phase === ph.id);
          return (
            <div key={ph.id} style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  paddingBottom: 8,
                  borderBottom: "1px solid var(--line)",
                }}
              >
                <b>{ph.name}</b>
                <span className="label">{col.length}</span>
              </div>
              {col.slice(0, ph.id === "delivered" ? 8 : 40).map((p) => {
                const pr = progress(p.checklist);
                const client = contacts.find((c) => c.id === p.contact_id);
                return (
                  <Link
                    key={p.id}
                    to={`/productions/${p.id}`}
                    className="card"
                    style={{ display: "flex", flexDirection: "column", gap: 6, padding: 12 }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <b style={{ fontSize: 14 }}>{p.title}</b>
                      <span className="label">{PKINDS.find((k) => k.id === p.kind)?.name}</span>
                    </div>
                    {client && <span className="small">{client.company || client.name}</span>}
                    <span className="small">
                      {p.shoot_on
                        ? `Shoot ${when(p.shoot_on)}`
                        : p.deliver_on
                          ? `Deliver ${when(p.deliver_on)}`
                          : "No dates yet"}
                    </span>
                    {pr.total > 0 && (
                      <div className="bar" aria-label={`${pr.done} of ${pr.total} done`}>
                        <i style={{ width: `${(pr.done / pr.total) * 100}%` }} />
                      </div>
                    )}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </div>
      {list.length === 0 && <p className="empty">Nothing in production. Start one from a won lead or here.</p>}
      {live.length > 0 && <p className="small">{live.length} in progress.</p>}
      {adding && <NewProduction onClose={() => setAdding(false)} />}
    </>
  );
}

function NewProduction({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const contacts = useContacts().data ?? [];
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<PKind>("video");
  const [contact, setContact] = useState("");
  async function submit() {
    const r = must(
      await supabase
        .from("productions")
        .insert({
          title: title.trim(),
          kind,
          contact_id: contact || null,
          checklist: startingChecklist(kind),
          phase: "pre",
        })
        .select("id")
        .single(),
    ) as { id: string };
    nav(`/productions/${r.id}`);
  }
  return (
    <Sheet
      title="New production"
      onClose={onClose}
      foot={
        <button type="button" className="btn dark" disabled={!title.trim()} onClick={submit}>
          Create
        </button>
      }
    >
      <Field label="Name">
        <input
          className="input"
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Atlas spring campaign"
        />
      </Field>
      <div style={{ overflowX: "auto" }}>
        <Seg label="Kind" value={kind} onChange={setKind} options={PKINDS} />
      </div>
      <Field label="Client">
        <select className="input" value={contact} onChange={(e) => setContact(e.target.value)}>
          <option value="">— Personal project</option>
          {contacts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.company ? `${c.company} · ${c.name}` : c.name}
            </option>
          ))}
        </select>
      </Field>
      <p className="small">
        It starts with a checklist for its kind: pre-production, the shoot, post. Change it freely.
      </p>
    </Sheet>
  );
}

export function ProductionScreen() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const contacts = useContacts().data ?? [];
  const [p, setP] = useState<Production | null>(null);
  const [tab, setTab] = useState<"plan" | "shots" | "crew" | "post">("plan");
  const [status, setStatus] = useState("");
  const [costs, setCosts] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    (async () => {
      const r = must(await supabase.from("productions").select("*").eq("id", id!).single()) as Production;
      setP({ ...r, fee: r.fee == null ? null : Number(r.fee), budget: r.budget == null ? null : Number(r.budget) });
    })();
  }, [id]);

  function change(patch: Partial<Production>) {
    if (!p) return;
    const np = { ...p, ...patch };
    setP(np);
    setStatus("Saving…");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      const { id: _i, created_at: _c, updated_at: _u, ...row } = np;
      const { error } = await supabase.from("productions").update(row).eq("id", np.id);
      setStatus(error ? "Not saved: " + error.message : "Saved");
      qc.invalidateQueries({ queryKey: ["productions"] });
    }, 700);
  }
  if (!p) return <p className="label">Opening…</p>;

  const client = contacts.find((c) => c.id === p.contact_id);
  const cost = crewCost(p.crew);
  const phaseChecks = (ph: Check["phase"]) => p.checklist.map((x, i) => ({ x, i })).filter(({ x }) => x.phase === ph);
  const toggle = (i: number) =>
    change({ checklist: p.checklist.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) });
  async function openPage() {
    const pid = p!.page_id ?? (await createPage("treatment", `${p!.title} · treatment`));
    if (!p!.page_id) change({ page_id: pid });
    nav(`/pages/${pid}`);
  }
  async function openBoard() {
    const bid = p!.board_id ?? (await createBoard(`${p!.title} · moodboard`));
    if (!p!.board_id) change({ board_id: bid });
    nav(`/whiteboards/${bid}`);
  }

  return (
    <>
      <div className="head no-print">
        <div className="t">
          <Link to="/productions" className="label">
            ← Productions
          </Link>
          <input
            value={p.title}
            onChange={(e) => change({ title: e.target.value })}
            aria-label="Production name"
            style={{
              border: 0,
              outline: "none",
              padding: 0,
              fontSize: "clamp(32px,4.5vw,48px)",
              fontWeight: 700,
              letterSpacing: "-0.035em",
              background: "none",
              width: "100%",
            }}
          />
          <span className="small">
            {PKINDS.find((k) => k.id === p.kind)?.name}
            {client ? ` · ${client.company || client.name}` : ""} · <span role="status">{status}</span>
          </span>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn small" onClick={openPage}>
            {p.page_id ? "Treatment" : "+ Treatment page"}
          </button>
          <button type="button" className="btn small" onClick={openBoard}>
            {p.board_id ? "Moodboard" : "+ Moodboard"}
          </button>
          {p.contact_id && (
            <Link className="btn small" to={`/invoices/new?kind=quote&contact=${p.contact_id}`}>
              Quote
            </Link>
          )}
          <button type="button" className="btn small" onClick={() => window.print()}>
            Call sheet
          </button>
          <Confirm
            className="btn small"
            onConfirm={async () => {
              must(await supabase.from("productions").delete().eq("id", p.id));
              qc.invalidateQueries({ queryKey: ["productions"] });
              nav("/productions");
            }}
          />
        </div>
      </div>

      <div className="no-print" style={{ overflowX: "auto" }}>
        <Seg label="Phase" value={p.phase} onChange={(phase: Phase) => change({ phase })} options={PHASES} />
      </div>

      <section className="stats no-print" style={{ ["--cols" as string]: 4 }}>
        <div>
          <span className="label">Shoot</span>
          <input
            className="input"
            type="date"
            value={p.shoot_on ?? ""}
            onChange={(e) => change({ shoot_on: e.target.value || null })}
            aria-label="Shoot day"
          />
        </div>
        <div>
          <span className="label">Deliver</span>
          <input
            className="input"
            type="date"
            value={p.deliver_on ?? ""}
            onChange={(e) => change({ deliver_on: e.target.value || null })}
            aria-label="Delivery"
          />
        </div>
        <div>
          <span className="label">Fee</span>
          <input
            className="input num"
            inputMode="decimal"
            placeholder={p.currency}
            value={p.fee ?? ""}
            onChange={(e) => change({ fee: e.target.value ? Number(e.target.value) : null })}
            aria-label="Fee"
          />
        </div>
        <div>
          <span className="label">Crew cost</span>
          <span className="stat" style={{ fontSize: 24 }}>
            {fmt(cost)}
          </span>
          <span className="small">{p.fee ? `${fmt(p.fee - cost)} left from the fee` : p.currency}</span>
        </div>
      </section>

      <div className="seg no-print" role="tablist">
        {(
          [
            ["plan", "Plan"],
            ["shots", "Shots"],
            ["crew", "Crew & gear"],
            ["post", "Post"],
          ] as const
        ).map(([k, n]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            className={tab === k ? "on" : ""}
            onClick={() => setTab(k)}
          >
            {n}
          </button>
        ))}
      </div>

      <div className="no-print">
        {tab === "plan" && (
          <div className="two">
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <Field label="Brief">
                <textarea
                  className="input"
                  style={{ minHeight: 160 }}
                  value={p.brief}
                  onChange={(e) => change({ brief: e.target.value })}
                  placeholder="What it's for, who it speaks to, what it should feel like."
                />
              </Field>
              <div className="grid2">
                <Field label="Location">
                  <input className="input" value={p.location} onChange={(e) => change({ location: e.target.value })} />
                </Field>
                <Field label="Call time">
                  <input
                    className="input"
                    value={p.call_time}
                    onChange={(e) => change({ call_time: e.target.value })}
                    placeholder="06:30"
                  />
                </Field>
              </div>
              <div className="grid2">
                <Field label="Client">
                  <select
                    className="input"
                    value={p.contact_id ?? ""}
                    onChange={(e) => change({ contact_id: e.target.value || null })}
                  >
                    <option value="">— Personal project</option>
                    {contacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.company || c.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Hat">
                  <select className="input" value={p.hat} onChange={(e) => change({ hat: e.target.value })}>
                    {HATS.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Notes">
                <textarea className="input" value={p.notes} onChange={(e) => change({ notes: e.target.value })} />
              </Field>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
              <Checklist
                title="Pre-production"
                items={phaseChecks("pre")}
                onToggle={toggle}
                onAdd={(text) => change({ checklist: [...p.checklist, { phase: "pre", text, done: false }] })}
                onRemove={(i) => change({ checklist: p.checklist.filter((_, j) => j !== i) })}
              />
              <Checklist
                title="Shoot day"
                items={phaseChecks("prod")}
                onToggle={toggle}
                onAdd={(text) => change({ checklist: [...p.checklist, { phase: "prod", text, done: false }] })}
                onRemove={(i) => change({ checklist: p.checklist.filter((_, j) => j !== i) })}
              />
              <Schedule p={p} change={change} />
            </div>
          </div>
        )}
        {tab === "shots" && (
          <Items
            title="Shot list"
            items={p.shots}
            placeholder="Wide · Heni walks into the gym, morning light"
            onChange={(shots) => change({ shots })}
            numbered
          />
        )}
        {tab === "crew" && (
          <div className="two">
            <CrewList p={p} change={change} onCosts={() => setCosts(true)} />
            <Items
              title="Gear"
              items={p.gear}
              placeholder="FX3 + 24-70, 2 batteries"
              onChange={(gear) => change({ gear })}
            />
          </div>
        )}
        {tab === "post" && (
          <Checklist
            title="Post-production"
            items={phaseChecks("post")}
            onToggle={toggle}
            onAdd={(text) => change({ checklist: [...p.checklist, { phase: "post", text, done: false }] })}
            onRemove={(i) => change({ checklist: p.checklist.filter((_, j) => j !== i) })}
          />
        )}
      </div>

      <CallSheet p={p} client={client?.company || client?.name || ""} />
      {costs && <CostsSheet p={p} onClose={() => setCosts(false)} />}
    </>
  );
}

function Checklist({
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

function Items({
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
              style={{ border: 0, outline: "none", flex: 1, background: "none", fontSize: 15 }}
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

function Schedule({ p, change }: { p: Production; change: (x: Partial<Production>) => void }) {
  const [time, setTime] = useState("");
  const [text, setText] = useState("");
  return (
    <div>
      <div className="sec-head">
        <h2 className="sec">Day schedule</h2>
      </div>
      {p.schedule.map((s, i) => (
        <div key={i} className="row" style={{ padding: "10px 0" }}>
          <span className="num" style={{ width: 56, fontFamily: "var(--mono)", fontSize: 13 }}>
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

function CrewList({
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

function CostsSheet({ p, onClose }: { p: Production; onClose: () => void }) {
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
function CallSheet({ p, client }: { p: Production; client: string }) {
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
          <div style={{ fontSize: 22, fontWeight: 700 }}>{p.title}</div>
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

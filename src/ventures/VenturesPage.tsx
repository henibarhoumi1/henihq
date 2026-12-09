import { Empty } from "@/components/Empty";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Confirm, Field } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { IconPicker, Thumb } from "@/components/Thumb";
import { toast } from "@/components/Toast";
import { fmt } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import {
  economics,
  LEGAL,
  projection,
  readiness,
  SECTIONS,
  STAGES,
  unitCost,
  type Cost,
  type Material,
  type Model,
  type Stage,
  type Step,
  type Venture,
} from "./model";

const useVentures = () =>
  useQuery({
    queryKey: ["ventures"],
    queryFn: async () =>
      must(await supabase.from("ventures").select("*").order("updated_at", { ascending: false })) as Venture[],
  });
const uid = () => Math.random().toString(36).slice(2, 10);

/** Every business idea, and how far each one is from a real plan. */
export function VenturesPage() {
  const list = useVentures().data;
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [name, setName] = useState("");
  const [pitch, setPitch] = useState("");
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  useEffect(() => {
    if (params.get("new")) {
      setOpen(true);
      setParams({}, { replace: true });
    }
  }, [params, setParams]);
  async function create() {
    if (!name.trim()) return;
    const r = must(
      await supabase
        .from("ventures")
        .insert({
          name: name.trim(),
          pitch: pitch.trim(),
          steps: [{ id: uid(), text: "Answer the key questions", done: false, due: null }],
        })
        .select("id")
        .single(),
    ) as { id: string };
    qc.invalidateQueries({ queryKey: ["ventures"] });
    nav(`/ventures/${r.id}`);
  }
  const active = (list ?? []).filter((v) => v.stage !== "dropped" && v.stage !== "parked");
  const shelf = (list ?? []).filter((v) => v.stage === "dropped" || v.stage === "parked");
  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Brain</div>
          <h1 className="big">Business ideas</h1>
          <p className="lede">
            Drop an idea in. It asks the questions that make it a business: customers, offer, operations, costs,
            paperwork, profit, and the next step.
          </p>
        </div>
        <button type="button" className="btn dark" onClick={() => setOpen(true)}>
          <Icon name="plus" size={16} />
          New idea
        </button>
      </div>
      {open && (
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <Field label="Name it">
            <input
              className="input"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Rental studio in La Marsa"
            />
          </Field>
          <Field label="In one sentence">
            <input
              className="input"
              value={pitch}
              onChange={(e) => setPitch(e.target.value)}
              placeholder="A small daylight studio brands rent by the hour, with gear included."
            />
          </Field>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn dark" disabled={!name.trim()}>
              Start shaping it
            </button>
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {list === undefined ? (
        <div className="cardgrid">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton" style={{ height: 160 }} />
          ))}
        </div>
      ) : (
        <>
          {list.length === 0 && !open ? (
            <Empty
              icon="venture"
              title="No ideas yet"
              action={
                <button type="button" className="btn dark" onClick={() => setOpen(true)}>
                  New idea
                </button>
              }
            >
              Next time one hits, put it here before it fades. Five minutes of questions tells you if it's worth a
              weekend.
            </Empty>
          ) : (
            <div className="cardgrid">
              {active.map((v) => (
                <VentureCard key={v.id} v={v} />
              ))}
              <button type="button" className="add-tile" onClick={() => setOpen(true)}>
                + New idea
                <span>Customers, offer, costs, paperwork, profit: answered one at a time.</span>
              </button>
            </div>
          )}
          {shelf.length > 0 && (
            <>
              <h2 className="sec">On the shelf</h2>
              <div className="cardgrid">
                {shelf.map((v) => (
                  <VentureCard key={v.id} v={v} />
                ))}
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}

function VentureCard({ v }: { v: Venture }) {
  const r = readiness(v);
  const e = economics(v);
  return (
    <Link to={`/ventures/${v.id}`} className="libcard venture">
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <Thumb name={v.name} icon={v.icon} size={44} />
        <span style={{ minWidth: 0 }}>
          <span style={{ display: "block", fontWeight: 600, fontSize: 16 }}>{v.name}</span>
          <span className="small">
            {STAGES.find((s) => s.id === v.stage)?.name} · updated{" "}
            {new Date(v.updated_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
          </span>
        </span>
      </div>
      {v.pitch && (
        <p className="small" style={{ margin: 0 }}>
          {v.pitch}
        </p>
      )}
      <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between" }} className="small">
          <span>Ready {r.pct}%</span>
          <span>
            {e.scenarios[1].revenue
              ? `${e.scenarios[1].profit >= 0 ? "+" : "−"}${fmt(Math.abs(e.scenarios[1].profit))} TND / month expected`
              : "No numbers yet"}
          </span>
        </div>
        <div className="bar">
          <i style={{ width: `${r.pct}%` }} />
        </div>
      </div>
    </Link>
  );
}

/** One idea, shaped section by section. Saves as you type. */
export function VentureScreen() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["venture", id],
    queryFn: async () => must(await supabase.from("ventures").select("*").eq("id", id!).single()) as Venture,
  });
  const [v, setV] = useState<Venture | null>(null);
  const [state, setState] = useState<"saved" | "saving" | "dirty">("saved");
  const [sec, setSec] = useState("overview");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (q.data && !v) setV(q.data);
  }, [q.data, v]);
  const pending = useRef<Partial<Venture>>({});
  function change(p: Partial<Venture>) {
    setV((cur) => (cur ? { ...cur, ...p } : cur));
    setState("dirty");
    pending.current = { ...pending.current, ...p };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 700);
  }
  async function flush() {
    const send = pending.current;
    pending.current = {};
    if (!Object.keys(send).length) return;
    setState("saving");
    const { error } = await supabase.from("ventures").update(send).eq("id", id!);
    if (error) {
      toast(error.message, "err");
      setState("dirty");
      return;
    }
    setState("saved");
    qc.invalidateQueries({ queryKey: ["ventures"] });
  }
  // Leaving the page saves what's still waiting.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      void flush();
    },
    [],
  );  
  if (!v)
    return q.error ? (
      <p className="err">{String((q.error as Error).message)}</p>
    ) : (
      <div className="skeleton" style={{ height: 400 }} />
    );
  const r = readiness(v);
  const e = economics(v);
  const nav2 = [
    { id: "overview", name: "Overview", icon: "chart" },
    ...SECTIONS.map((s) => ({ id: s.id, name: s.name, icon: s.icon })),
    { id: "production", name: "Production", icon: "settings" },
    { id: "costs", name: "Costs", icon: "list" },
    { id: "numbers", name: "Profit", icon: "money" },
    { id: "legal", name: "Legal", icon: "invoice" },
    { id: "steps", name: "Execution", icon: "check" },
  ];
  const setModel = (p: Partial<Model>) => change({ model: { ...v.model, ...p } });

  return (
    <>
      <div className="head">
        <div className="t" style={{ flex: 1, minWidth: 260 }}>
          <Link to="/ventures" className="label" style={{ display: "flex", gap: 4, alignItems: "center" }}>
            <Icon name="back" size={14} />
            Business machine
          </Link>
          <input
            className="title-input"
            value={v.name}
            onChange={(x) => change({ name: x.target.value })}
            aria-label="Name"
          />
          <input
            className="input bare"
            value={v.pitch}
            onChange={(x) => change({ pitch: x.target.value })}
            placeholder="One sentence: what, for whom, why it's better."
            aria-label="Pitch"
          />
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span className="small" aria-live="polite">
            {state === "saved" ? "Saved" : state === "saving" ? "Saving…" : "Editing"}
          </span>
          <select
            className="input"
            style={{ width: "auto" }}
            value={v.stage}
            onChange={(x) => change({ stage: x.target.value as Stage })}
            aria-label="Stage"
          >
            {STAGES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="vgrid">
        <nav className="vnav" aria-label="Sections">
          {nav2.map((s) => (
            <button
              key={s.id}
              type="button"
              className={sec === s.id ? "on" : ""}
              onClick={() => {
                setSec(s.id);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              <Icon name={s.icon} size={16} />
              <span>{s.name}</span>
              {SECTIONS.find((x) => x.id === s.id)?.qs.every((qq) => (v.answers[qq.id] ?? "").trim()) && (
                <Icon name="check" size={14} className="done-mark" />
              )}
            </button>
          ))}
        </nav>

        <div className="m-col">
          {sec === "overview" && (
            <>
              <section className="stats">
                <div>
                  <span className="label">Ready</span>
                  <span className="stat">{r.pct}%</span>
                  <div className="bar">
                    <i style={{ width: `${r.pct}%` }} />
                  </div>
                </div>
                <div>
                  <span className="label">Startup money</span>
                  <span className="stat">{fmt(e.startup)}</span>
                  <span className="small">TND, one time</span>
                </div>
                <div>
                  <span className="label">Break-even</span>
                  <span className="stat">{e.breakEven ?? "—"}</span>
                  <span className="small">
                    {e.breakEven
                      ? `${v.model.unit ? v.model.unit + "s" : "units"} a month · about ${Math.ceil(e.breakEven / 26)} a working day`
                      : e.perUnit <= 0 && v.model.price
                        ? "Each sale loses money: raise the price or cut unit cost"
                        : "Add price and costs"}
                  </span>
                </div>
                <div>
                  <span className="label">Expected month</span>
                  <span
                    className="stat"
                    style={{
                      color:
                        e.scenarios[1].profit < 0
                          ? "var(--danger)"
                          : e.scenarios[1].profit > 0
                            ? "var(--mint)"
                            : undefined,
                    }}
                  >
                    {e.scenarios[1].profit < 0 ? "−" : "+"}
                    {fmt(Math.abs(e.scenarios[1].profit))}
                  </span>
                  <span className="small">
                    {e.payback ? `pays back the start in ${e.payback} months` : "profit after tax"}
                  </span>
                </div>
              </section>
              <div className="m-pair">
                <section className="panel">
                  <div className="pill-head">
                    <h2>What's missing</h2>
                  </div>
                  {r.gaps.length === 0 ? (
                    <p style={{ margin: 0 }}>Everything key is covered. Run the test, then commit.</p>
                  ) : (
                    r.gaps.slice(0, 8).map((g) => (
                      <div key={g} className="kv" style={{ justifyContent: "flex-start", gap: 10 }}>
                        <Icon name="target" size={15} />
                        <span>{g}</span>
                      </div>
                    ))
                  )}
                </section>
                <section className="panel">
                  <div className="pill-head">
                    <h2>Next steps</h2>
                    <button type="button" className="btn small" onClick={() => setSec("steps")}>
                      All
                    </button>
                  </div>
                  {v.steps
                    .filter((s) => !s.done)
                    .slice(0, 5)
                    .map((s) => (
                      <label key={s.id} className="check">
                        <input
                          type="checkbox"
                          checked={s.done}
                          onChange={() =>
                            change({ steps: v.steps.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)) })
                          }
                        />
                        {s.text}
                        {s.due && (
                          <span className="small">
                            {" "}
                            ·{" "}
                            {new Date(s.due + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                          </span>
                        )}
                      </label>
                    ))}
                  {!v.steps.some((s) => !s.done) && (
                    <p className="small" style={{ margin: 0 }}>
                      No open steps.
                    </p>
                  )}
                </section>
              </div>
              <section className="panel">
                <div className="pill-head">
                  <h2>The plan on one page</h2>
                </div>
                {SECTIONS.map((s) => (
                  <div key={s.id} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <b>{s.name}</b>
                    {s.qs
                      .filter((qq) => (v.answers[qq.id] ?? "").trim())
                      .map((qq) => (
                        <p key={qq.id} style={{ margin: 0 }}>
                          <span className="small">{qq.q} </span>
                          {v.answers[qq.id]}
                        </p>
                      ))}
                    {!s.qs.some((qq) => (v.answers[qq.id] ?? "").trim()) && (
                      <button
                        type="button"
                        className="small"
                        style={{ border: 0, background: "none", padding: 0, textAlign: "left", color: "var(--lilac)" }}
                        onClick={() => setSec(s.id)}
                      >
                        Not answered yet ›
                      </button>
                    )}
                  </div>
                ))}
              </section>
              <div className="panel" style={{ flexDirection: "row", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
                <IconPicker
                  value={v.icon}
                  name={v.name}
                  onChange={(icon) => change({ icon })}
                  label="Logo or picture"
                />
                <span style={{ marginLeft: "auto" }}>
                  <Confirm
                    onConfirm={async () => {
                      must(await supabase.from("ventures").delete().eq("id", v.id));
                      qc.invalidateQueries({ queryKey: ["ventures"] });
                      toast("Deleted");
                      nav("/ventures");
                    }}
                  >
                    Delete this idea
                  </Confirm>
                </span>
              </div>
            </>
          )}

          {SECTIONS.filter((s) => s.id === sec).map((s) => (
            <section key={s.id} className="panel">
              <div className="pill-head">
                <h2 style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <Icon name={s.icon} size={20} />
                  {s.name}
                </h2>
              </div>
              <p style={{ margin: 0 }}>{s.intro}</p>
              {s.qs.map((qq) => (
                <label key={qq.id} className="field qa">
                  <span style={{ fontSize: 16, color: "var(--ink)", fontWeight: 600 }}>
                    {qq.q}
                    {qq.key && (
                      <span className="tag" style={{ marginLeft: 8 }}>
                        Key
                      </span>
                    )}
                  </span>
                  {qq.hint && (
                    <span className="small" style={{ fontWeight: 600 }}>
                      {qq.hint}
                    </span>
                  )}
                  <textarea
                    className="input"
                    rows={3}
                    value={v.answers[qq.id] ?? ""}
                    onChange={(x) => change({ answers: { ...v.answers, [qq.id]: x.target.value } })}
                  />
                </label>
              ))}
              <NextSection cur={s.id} go={setSec} nav={nav2} />
            </section>
          ))}

          {sec === "production" && <Production v={v} setModel={setModel} />}
          {sec === "costs" && <Costs costs={v.costs} onChange={(costs) => change({ costs })} />}
          {sec === "numbers" && <Numbers v={v} setModel={setModel} />}
          {sec === "legal" && (
            <section className="panel">
              <div className="pill-head">
                <h2>Legal and paperwork</h2>
              </div>
              <p style={{ margin: 0 }}>
                The usual steps to start in Tunisia. Rules change and depend on the activity: confirm each with an
                accountant or lawyer.
              </p>
              {LEGAL.map((l) => (
                <label key={l.id} className="check legal">
                  <input
                    type="checkbox"
                    checked={!!v.model.checks?.[l.id]}
                    onChange={(x) => setModel({ checks: { ...(v.model.checks ?? {}), [l.id]: x.target.checked } })}
                  />
                  <span>
                    <b>{l.name}</b>
                    <span className="small" style={{ display: "block" }}>
                      {l.hint}
                    </span>
                  </span>
                </label>
              ))}
              <label className="field">
                <span>Notes: form chosen, accountant, costs of setup</span>
                <textarea
                  className="input"
                  rows={3}
                  value={v.answers.legal_notes ?? ""}
                  onChange={(x) => change({ answers: { ...v.answers, legal_notes: x.target.value } })}
                />
              </label>
            </section>
          )}
          {sec === "steps" && <Steps steps={v.steps} onChange={(steps) => change({ steps })} />}
        </div>
      </div>
    </>
  );
}

function NextSection({ cur, go, nav }: { cur: string; go: (s: string) => void; nav: { id: string; name: string }[] }) {
  const i = nav.findIndex((x) => x.id === cur);
  const next = nav[i + 1];
  if (!next) return null;
  return (
    <button
      type="button"
      className="btn"
      style={{ alignSelf: "flex-end" }}
      onClick={() => {
        go(next.id);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }}
    >
      Next: {next.name}
      <Icon name="chevron" size={16} />
    </button>
  );
}

const numIn = (val: number | undefined | null, set: (n: number) => void, label: string, suffix?: string) => (
  <label className="field">
    <span>{label}</span>
    <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <input
        className="input num"
        inputMode="decimal"
        value={val ?? ""}
        onChange={(e) => set(Number(e.target.value.replace(",", ".")) || 0)}
      />
      {suffix && <span className="small">{suffix}</span>}
    </span>
  </label>
);

function Production({ v, setModel }: { v: Venture; setModel: (p: Partial<Model>) => void }) {
  const m = v.model;
  const mats = m.materials ?? [];
  const u = unitCost(m);
  const setMat = (i: number, p: Partial<Material>) =>
    setModel({ materials: mats.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  return (
    <section className="panel">
      <div className="pill-head">
        <h2>Production</h2>
      </div>
      <p style={{ margin: 0 }}>
        What one {m.unit || "unit"} costs to make. Put materials for a whole batch; HQ divides by the batch size. For a
        service, use time and leave materials empty.
      </p>
      <div className="grid3">
        <label className="field">
          <span>Unit called</span>
          <input
            className="input"
            value={m.unit ?? ""}
            onChange={(e) => setModel({ unit: e.target.value })}
            placeholder="candle, shoot, hour"
          />
        </label>
        {numIn(m.batch, (batch) => setModel({ batch }), "Units per batch")}
        {numIn(m.capacity, (capacity) => setModel({ capacity }), "Most you can make a month")}
      </div>
      <b>Materials per batch</b>
      {mats.map((x, i) => (
        <div key={x.id} className="cost-row">
          <input
            className="input"
            value={x.name}
            onChange={(e) => setMat(i, { name: e.target.value })}
            placeholder="Wax (kg)"
            aria-label="Material"
          />
          <input
            className="input num"
            inputMode="decimal"
            value={x.qty || ""}
            onChange={(e) => setMat(i, { qty: Number(e.target.value.replace(",", ".")) || 0 })}
            placeholder="Qty"
            aria-label="Quantity"
          />
          <input
            className="input num"
            inputMode="decimal"
            value={x.cost || ""}
            onChange={(e) => setMat(i, { cost: Number(e.target.value.replace(",", ".")) || 0 })}
            placeholder="Cost each"
            aria-label="Cost each"
          />
          <span className="num small" style={{ textAlign: "right" }}>
            {fmt(x.qty * x.cost)}
          </span>
          <button
            type="button"
            className="icon-btn sm"
            onClick={() => setModel({ materials: mats.filter((_, j) => j !== i) })}
            aria-label="Remove"
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn small"
        style={{ alignSelf: "flex-start" }}
        onClick={() => setModel({ materials: [...mats, { id: uid(), name: "", qty: 1, cost: 0 }] })}
      >
        <Icon name="plus" size={14} />
        Material
      </button>
      <div className="grid2">
        {numIn(m.laborMin, (laborMin) => setModel({ laborMin }), "Work time per unit", "min")}
        {numIn(m.hourly, (hourly) => setModel({ hourly }), "Cost of an hour of work", "TND")}
      </div>
      <div className="kv">
        <span>Materials per unit</span>
        <b className="num">{fmt(u.materials)} TND</b>
      </div>
      <div className="kv">
        <span>Work per unit</span>
        <b className="num">{fmt(u.labor)} TND</b>
      </div>
      <div className="kv">
        <span>One {m.unit || "unit"} costs</span>
        <b className="num" style={{ fontSize: 20 }}>
          {u.total.toLocaleString("en-US", { maximumFractionDigits: 2 })} TND
        </b>
      </div>
      {(m.batch ?? 0) > 1 && (
        <div className="kv">
          <span>One batch of {m.batch}</span>
          <b className="num">{fmt(u.total * (m.batch ?? 1))} TND</b>
        </div>
      )}
    </section>
  );
}

function Costs({ costs, onChange }: { costs: Cost[]; onChange: (c: Cost[]) => void }) {
  const add = (kind: Cost["kind"], name = "") => onChange([...costs, { id: uid(), name, kind, amount: 0 }]);
  const IDEAS = {
    startup: ["Equipment", "Setup and registration", "Branding and website", "First stock", "Deposit / rent advance"],
    monthly: ["Rent", "Salaries / freelancers", "Software", "Ads", "Accountant", "Internet and phone", "Your own pay"],
  };
  return (
    <>
      {(["startup", "monthly"] as const).map((k) => {
        const rows = costs.filter((c) => c.kind === k);
        const total = rows.reduce((t, c) => t + (Number(c.amount) || 0), 0);
        return (
          <section key={k} className="panel">
            <div className="pill-head">
              <h2>{k === "startup" ? "To start (one time)" : "Every month (fixed)"}</h2>
              <b className="num">{fmt(total)} TND</b>
            </div>
            {rows.map((c) => (
              <div key={c.id} className="cost-row two">
                <input
                  className="input"
                  value={c.name}
                  onChange={(e) => onChange(costs.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)))}
                  placeholder="What"
                  aria-label="Cost"
                />
                <input
                  className="input num"
                  inputMode="decimal"
                  value={c.amount || ""}
                  onChange={(e) =>
                    onChange(
                      costs.map((x) =>
                        x.id === c.id ? { ...x, amount: Number(e.target.value.replace(",", ".")) || 0 } : x,
                      ),
                    )
                  }
                  placeholder="TND"
                  aria-label="Amount"
                />
                <button
                  type="button"
                  className="icon-btn sm"
                  onClick={() => onChange(costs.filter((x) => x.id !== c.id))}
                  aria-label="Remove"
                >
                  <Icon name="close" size={14} />
                </button>
              </div>
            ))}
            <div className="chips">
              {IDEAS[k]
                .filter((i) => !rows.some((r) => r.name === i))
                .map((i) => (
                  <button key={i} type="button" className="chip" onClick={() => add(k, i)}>
                    + {i}
                  </button>
                ))}
              <button type="button" className="chip" onClick={() => add(k)}>
                + Other
              </button>
            </div>
            {k === "monthly" && (
              <p className="small" style={{ margin: 0 }}>
                Count your own pay if the business must replace income. Costs that grow with each sale go in Production,
                not here.
              </p>
            )}
          </section>
        );
      })}
    </>
  );
}

function Numbers({ v, setModel }: { v: Venture; setModel: (p: Partial<Model>) => void }) {
  const m = v.model;
  const e = economics(v);
  const p = projection(v);
  const maxAbs = Math.max(1, ...p.map((x) => Math.abs(x.cash)));
  return (
    <>
      <section className="panel">
        <div className="pill-head">
          <h2>Price and volume</h2>
        </div>
        <div className="grid3">
          {numIn(m.price, (price) => setModel({ price }), `Price per ${m.unit || "unit"}`, "TND")}
          <label className="field">
            <span>Cost per unit</span>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input
                className="input num"
                inputMode="decimal"
                value={m.varCost ?? ""}
                placeholder={`${unitCost(m).total} from production`}
                onChange={(x) =>
                  setModel({ varCost: x.target.value === "" ? null : Number(x.target.value.replace(",", ".")) || 0 })
                }
              />
              <span className="small">TND</span>
            </span>
          </label>
          {numIn(m.feesPct, (feesPct) => setModel({ feesPct }), "Fees on each sale", "%")}
        </div>
        <div className="grid3">
          {numIn(m.unitsLow, (unitsLow) => setModel({ unitsLow }), "Slow month", "sold")}
          {numIn(m.unitsMid, (unitsMid) => setModel({ unitsMid }), "Expected month", "sold")}
          {numIn(m.unitsHigh, (unitsHigh) => setModel({ unitsHigh }), "Strong month", "sold")}
        </div>
        <div className="grid2">
          {numIn(m.taxPct, (taxPct) => setModel({ taxPct }), "Tax on profit", "%")}
          {numIn(m.growthPct, (growthPct) => setModel({ growthPct }), "Growth a month", "%")}
        </div>
      </section>
      <section className="stats" style={{ ["--cols" as string]: 3 }}>
        <div>
          <span className="label">Kept per sale</span>
          <span className="stat">{fmt(e.perUnit)}</span>
          <span className="small">
            {e.marginPct != null ? `${e.marginPct}% of the price` : "after unit cost and fees"}
          </span>
        </div>
        <div>
          <span className="label">Break-even</span>
          <span className="stat">{e.breakEven ?? "—"}</span>
          <span className="small">sold a month to cover {fmt(e.fixed)} fixed</span>
        </div>
        <div>
          <span className="label">Capacity</span>
          <span className="stat">{m.capacity || "—"}</span>
          <span className="small">
            {e.capacityOk === false
              ? "Expected month is more than you can make"
              : e.capacityOk
                ? "Expected month fits"
                : "Set it in Production"}
          </span>
        </div>
      </section>
      <section className="panel">
        <div className="pill-head">
          <h2>Three months</h2>
        </div>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th></th>
                {e.scenarios.map((s) => (
                  <th key={s.name}>
                    {s.name}
                    <span className="small" style={{ display: "block", fontWeight: 600 }}>
                      {s.units} sold
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["Revenue", "revenue"],
                  ["Unit costs", "variable"],
                  ["Fees", "fees"],
                  ["Fixed costs", "fixed"],
                  ["Before tax", "profitBeforeTax"],
                  ["Tax", "tax"],
                ] as const
              ).map(([l, k]) => (
                <tr key={k}>
                  <td>{l}</td>
                  {e.scenarios.map((s) => (
                    <td key={s.name} className="num">
                      {k === "revenue" || k === "profitBeforeTax" ? "" : "−"}
                      {fmt(Math.abs(s[k]))}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="total">
                <td>Profit</td>
                {e.scenarios.map((s) => (
                  <td key={s.name} className="num" style={{ color: s.profit < 0 ? "var(--danger)" : "var(--mint)" }}>
                    {s.profit < 0 ? "−" : "+"}
                    {fmt(Math.abs(s.profit))}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel">
        <div className="pill-head">
          <h2>First year, cash in the business</h2>
          <span className="small">
            {e.payback
              ? `Back to zero in month ${p.findIndex((x) => x.cash >= 0) + 1 || "—"}`
              : "Doesn't pay back at expected volume"}
          </span>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(12, minmax(0,1fr))",
            gap: 6,
            alignItems: "center",
            height: 180,
            position: "relative",
          }}
          role="img"
          aria-label="Cash over the first twelve months"
        >
          <div style={{ position: "absolute", left: 0, right: 0, top: "50%", borderTop: "1px dashed var(--line)" }} />
          {p.map((x) => (
            <div
              key={x.m}
              style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center" }}
              title={`Month ${x.m}: ${fmt(x.cash)} TND`}
            >
              <div
                style={{
                  height: `${(Math.abs(x.cash) / maxAbs) * 50}%`,
                  background: x.cash >= 0 ? "var(--mint)" : "rgba(255,176,168,0.6)",
                  borderRadius: 6,
                  alignSelf: "stretch",
                  marginTop: x.cash >= 0 ? "auto" : "50%",
                  marginBottom: x.cash >= 0 ? "50%" : "auto",
                  transform: x.cash >= 0 ? "translateY(0)" : undefined,
                }}
              />
            </div>
          ))}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(12, minmax(0,1fr))", gap: 6 }}>
          {p.map((x) => (
            <span key={x.m} className="small" style={{ textAlign: "center" }}>
              M{x.m}
            </span>
          ))}
        </div>
      </section>
    </>
  );
}

function Steps({ steps, onChange }: { steps: Step[]; onChange: (s: Step[]) => void }) {
  const [t, setT] = useState("");
  const [due, setDue] = useState("");
  const open = useMemo(() => steps.filter((s) => !s.done), [steps]);
  const done = steps.filter((s) => s.done);
  const SUGGEST = [
    "Talk to 5 possible customers",
    "Pre-sell to 3 people",
    "Check the name with INNORPI",
    "Meet an accountant",
    "Price the equipment",
    "Make the Instagram page",
    "Set a stop limit (money and months)",
  ];
  return (
    <section className="panel">
      <div className="pill-head">
        <h2>Execution</h2>
        <span className="small">
          {done.length}/{steps.length} done
        </span>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!t.trim()) return;
          onChange([...steps, { id: uid(), text: t.trim(), done: false, due: due || null }]);
          setT("");
          setDue("");
        }}
        style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
      >
        <input
          className="input"
          style={{ flex: "1 1 220px" }}
          value={t}
          onChange={(e) => setT(e.target.value)}
          placeholder="Next concrete step"
          aria-label="New step"
        />
        <input
          className="input"
          type="date"
          style={{ width: "auto" }}
          value={due}
          onChange={(e) => setDue(e.target.value)}
          aria-label="Due"
        />
        <button className="btn dark" disabled={!t.trim()}>
          Add
        </button>
      </form>
      <div className="chips">
        {SUGGEST.filter((s) => !steps.some((x) => x.text === s)).map((s) => (
          <button
            key={s}
            type="button"
            className="chip"
            onClick={() => onChange([...steps, { id: uid(), text: s, done: false, due: null }])}
          >
            + {s}
          </button>
        ))}
      </div>
      {[...open, ...done].map((s) => (
        <div key={s.id} className="row" style={{ padding: "10px 0" }}>
          <label
            className="check"
            style={{ flex: 1, textDecoration: s.done ? "line-through" : undefined, opacity: s.done ? 0.7 : 1 }}
          >
            <input
              type="checkbox"
              checked={s.done}
              onChange={() => onChange(steps.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)))}
            />
            {s.text}
          </label>
          {s.due && (
            <span className="small">
              {new Date(s.due + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
            </span>
          )}
          <button
            type="button"
            className="icon-btn sm"
            onClick={() => onChange(steps.filter((x) => x.id !== s.id))}
            aria-label="Remove step"
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
    </section>
  );
}

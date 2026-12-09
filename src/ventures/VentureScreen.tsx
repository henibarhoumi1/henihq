import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Confirm } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { IconPicker } from "@/components/Thumb";
import { toast } from "@/components/Toast";
import { fmt } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import { economics, LEGAL, readiness, SECTIONS, STAGES, type Model, type Stage, type Venture } from "./model";
import { Production, Costs, Numbers, Steps } from "./sections";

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

export function NextSection({
  cur,
  go,
  nav,
}: {
  cur: string;
  go: (s: string) => void;
  nav: { id: string; name: string }[];
}) {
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

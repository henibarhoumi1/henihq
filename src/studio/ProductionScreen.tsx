import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Confirm, Field, Seg } from "@/components/Sheet";
import { useContacts } from "@/lib/api";
import { fmt, HATS } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import { createBoard } from "./BoardsPage";
import { createPage } from "./PagesPage";
import { crewCost, PHASES, PKINDS, type Check, type Phase, type Production } from "./production";
import { Checklist, Items, Schedule, CrewList, CostsSheet, CallSheet } from "./production-parts";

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
              fontSize: "var(--t-title)",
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
          <span className="stat" style={{ fontSize: 28 }}>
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

import { Empty } from "@/components/Empty";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Field } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { Thumb } from "@/components/Thumb";
import { fmt } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import { economics, readiness, STAGES, type Venture } from "./model";

const useVentures = () =>
  useQuery({
    queryKey: ["ventures"],
    queryFn: async () =>
      must(await supabase.from("ventures").select("*").order("updated_at", { ascending: false })) as Venture[],
  });

export const uid = () => Math.random().toString(36).slice(2, 10);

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

export const numIn = (val: number | undefined | null, set: (n: number) => void, label: string, suffix?: string) => (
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

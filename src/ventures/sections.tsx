import { useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { fmt } from "@/lib/money";
import {
  economics,
  projection,
  unitCost,
  type Cost,
  type Material,
  type Model,
  type Step,
  type Venture,
} from "./model";
import { uid, numIn } from "./VenturesPage";

export function Production({ v, setModel }: { v: Venture; setModel: (p: Partial<Model>) => void }) {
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

export function Costs({ costs, onChange }: { costs: Cost[]; onChange: (c: Cost[]) => void }) {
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

export function Numbers({ v, setModel }: { v: Venture; setModel: (p: Partial<Model>) => void }) {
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

export function Steps({ steps, onChange }: { steps: Step[]; onChange: (s: Step[]) => void }) {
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

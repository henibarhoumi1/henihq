import { useMemo, useRef, useState } from "react";
import { Field } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { toast } from "@/components/Toast";
import { useSettings } from "@/lib/api";
import { iso } from "@/lib/money";
import { addDays, dayRate, daysBetween, evaluate, fmtNum, vat } from "./calc";
import { store, Card } from "./ui";

// ── Calculator ───────────────────────────────────────────────────────────────────────────────────
export function Calculator() {
  const [x, setX] = useState("");
  const [hist, setHist] = useState<string[]>(() => store.get("calc", []));
  const result = useMemo(() => evaluate(x), [x]);
  const box = useRef<HTMLDivElement>(null);
  const press = (k: string) => {
    if (k === "C") return setX("");
    if (k === "⌫") return setX((s) => s.slice(0, -1));
    if (k === "=") {
      if (result == null) return;
      const h = [`${x} = ${fmtNum(result)}`, ...hist].slice(0, 6);
      setHist(h);
      store.set("calc", h);
      setX(String(result));
      return;
    }
    if (k === "±") return setX((s) => (s.startsWith("-") ? s.slice(1) : "-" + s));
    setX((s) => s + k);
  };
  const keys = ["C", "(", ")", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "%", "0", ".", "="];
  return (
    <Card id="calc" title="Calculator" icon="calc">
      <div
        ref={box}
        tabIndex={0}
        className="calc"
        onKeyDown={(e) => {
          const map: Record<string, string> = {
            "*": "×",
            "/": "÷",
            "-": "−",
            Enter: "=",
            "=": "=",
            Backspace: "⌫",
            Escape: "C",
            ",": ".",
          };
          const k = map[e.key] ?? (/^[0-9+().%]$/.test(e.key) ? e.key : null);
          if (k) {
            e.preventDefault();
            press(k);
          }
        }}
      >
        <div className="calc-screen">
          <div
            className="small num"
            style={{ minHeight: 18, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
          >
            {x || " "}
          </div>
          <div
            className="num"
            style={{ fontSize: "var(--t-title)", fontWeight: 700, letterSpacing: "-0.03em", textAlign: "right" }}
          >
            {result != null ? fmtNum(result) : x ? "…" : "0"}
          </div>
        </div>
        <div className="calc-keys">
          {keys.map((k) => (
            <button
              key={k}
              type="button"
              className={"ck" + ("÷×−+=".includes(k) ? " op" : "") + (k === "=" ? " eq" : "")}
              onClick={() => press(k)}
            >
              {k}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <button type="button" className="btn small" onClick={() => press("⌫")}>
            ⌫ Delete
          </button>
          {result != null && (
            <button
              type="button"
              className="btn small"
              onClick={() => {
                void navigator.clipboard?.writeText(String(result));
                toast("Copied");
              }}
            >
              <Icon name="copy" size={14} />
              Copy
            </button>
          )}
        </div>
        {hist.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {hist.map((h, i) => (
              <button
                key={i}
                type="button"
                className="small num"
                style={{ border: 0, background: "none", textAlign: "right", padding: 0 }}
                onClick={() => setX(h.split(" = ")[1].replace(/,/g, ""))}
              >
                {h}
              </button>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

// ── Money tools ──────────────────────────────────────────────────────────────────────────────────
export function Converter() {
  const fx = useSettings().data?.fx ?? { EUR: 3.4, USD: 3.1 };
  const [amt, setAmt] = useState("100");
  const [from, setFrom] = useState("EUR");
  const n = Number(amt.replace(",", ".")) || 0;
  const rate = (c: string) => (c === "TND" ? 1 : Number(fx[c] ?? 1));
  const tnd = n * rate(from);
  return (
    <Card title="Currency" icon="swap">
      <div style={{ display: "flex", gap: 8 }}>
        <input
          className="input num"
          inputMode="decimal"
          value={amt}
          onChange={(e) => setAmt(e.target.value)}
          aria-label="Amount"
          style={{ fontSize: 20, fontWeight: 700, flex: 1, minWidth: 0 }}
        />
        <div className="seg" role="group" aria-label="From">
          {["TND", "EUR", "USD"].map((c) => (
            <button key={c} type="button" className={from === c ? "on" : ""} onClick={() => setFrom(c)}>
              {c}
            </button>
          ))}
        </div>
      </div>
      {["TND", "EUR", "USD"]
        .filter((c) => c !== from)
        .map((c) => (
          <div key={c} style={{ display: "flex", justifyContent: "space-between", fontSize: 20 }}>
            <span>{c}</span>
            <b className="num">{fmtNum(Math.round((tnd / rate(c)) * 1000) / 1000)}</b>
          </div>
        ))}
      <span className="small">
        At your rates: 1 EUR = {fx.EUR} TND, 1 USD = {fx.USD} TND. Change them in Money settings.
      </span>
    </Card>
  );
}

export function Vat() {
  const [amt, setAmt] = useState("1000");
  const [rate, setRate] = useState(19);
  const [inc, setInc] = useState(false);
  const [wh, setWh] = useState("3");
  const v = vat(Number(amt.replace(",", ".")) || 0, rate, inc);
  const withheld = Math.round(v.ttc * (Number(wh.replace(",", ".")) || 0) * 10) / 1000;
  return (
    <Card title="Price, VAT, withholding" icon="invoice">
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input
          className="input num"
          inputMode="decimal"
          value={amt}
          onChange={(e) => setAmt(e.target.value)}
          aria-label="Amount"
          style={{ flex: "1 1 120px", fontSize: 20, fontWeight: 700 }}
        />
        <div className="seg" role="group" aria-label="Amount is">
          {[
            ["HT", false],
            ["TTC", true],
          ].map(([l, b]) => (
            <button
              key={String(l)}
              type="button"
              className={inc === b ? "on" : ""}
              onClick={() => setInc(b as boolean)}
            >
              {l as string}
            </button>
          ))}
        </div>
      </div>
      <div className="chips">
        {[19, 13, 7, 0].map((r) => (
          <button key={r} type="button" className={"chip" + (rate === r ? " on" : "")} onClick={() => setRate(r)}>
            VAT {r}%
          </button>
        ))}
      </div>
      <div className="kv">
        <span>Without VAT</span>
        <b className="num">{fmtNum(v.ht)}</b>
      </div>
      <div className="kv">
        <span>VAT {rate}%</span>
        <b className="num">{fmtNum(v.tax)}</b>
      </div>
      <div className="kv">
        <span>With VAT</span>
        <b className="num" style={{ fontSize: 20 }}>
          {fmtNum(v.ttc)}
        </b>
      </div>
      <div className="kv">
        <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
          Withheld at{" "}
          <input
            className="input num"
            value={wh}
            onChange={(e) => setWh(e.target.value)}
            style={{ width: 56, minHeight: 32, padding: "2px 8px" }}
            aria-label="Withholding rate"
          />
          %
        </span>
        <b className="num">−{fmtNum(withheld)}</b>
      </div>
      <div className="kv">
        <span>You receive</span>
        <b className="num" style={{ color: "var(--mint)" }}>
          {fmtNum(Math.round((v.ttc - withheld) * 1000) / 1000)}
        </b>
      </div>
      <span className="small">
        Check the withholding rate with your accountant; it depends on the client and the year.
      </span>
    </Card>
  );
}

export function DayRate() {
  const [v, setV] = useState(() => store.get("dayrate", { net: 4000, costs: 800, taxPct: 20, days: 12, hours: 8 }));
  const set = (k: keyof typeof v, s: string) => {
    const n = { ...v, [k]: Number(s.replace(",", ".")) || 0 };
    setV(n);
    store.set("dayrate", n);
  };
  const r = dayRate(v);
  return (
    <Card title="Day rate" icon="target">
      <div className="grid2">
        <Field label="Want to keep a month">
          <input
            className="input num"
            inputMode="decimal"
            value={v.net || ""}
            onChange={(e) => set("net", e.target.value)}
          />
        </Field>
        <Field label="Work costs a month">
          <input
            className="input num"
            inputMode="decimal"
            value={v.costs || ""}
            onChange={(e) => set("costs", e.target.value)}
          />
        </Field>
        <Field label="Taxes %">
          <input
            className="input num"
            inputMode="decimal"
            value={v.taxPct || ""}
            onChange={(e) => set("taxPct", e.target.value)}
          />
        </Field>
        <Field label="Paid days a month">
          <input
            className="input num"
            inputMode="decimal"
            value={v.days || ""}
            onChange={(e) => set("days", e.target.value)}
          />
        </Field>
      </div>
      <div style={{ display: "flex", gap: 20, alignItems: "baseline", flexWrap: "wrap" }}>
        <span>
          <span className="num" style={{ fontSize: 28, fontWeight: 700 }}>
            {fmtNum(r.day)}
          </span>{" "}
          <span className="small">TND a day</span>
        </span>
        <span className="small num">
          {fmtNum(r.hour)} an hour · {fmtNum(r.gross)} billed a month
        </span>
      </div>
    </Card>
  );
}

export function Split() {
  const [total, setTotal] = useState("");
  const [people, setPeople] = useState(2);
  const [tip, setTip] = useState(0);
  const t = (Number(total.replace(",", ".")) || 0) * (1 + tip / 100);
  return (
    <Card title="Split the bill" icon="contacts">
      <input
        className="input num"
        inputMode="decimal"
        placeholder="Total"
        value={total}
        onChange={(e) => setTotal(e.target.value)}
        style={{ fontSize: 20, fontWeight: 700 }}
        aria-label="Total"
      />
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setPeople(Math.max(1, people - 1))}
          aria-label="Fewer people"
        >
          <Icon name="minus" size={16} />
        </button>
        <b className="num" style={{ minWidth: 80, textAlign: "center" }}>
          {people} people
        </b>
        <button type="button" className="icon-btn" onClick={() => setPeople(people + 1)} aria-label="More people">
          <Icon name="plus" size={16} />
        </button>
      </div>
      <div className="chips">
        {[0, 5, 10, 15].map((p) => (
          <button key={p} type="button" className={"chip" + (tip === p ? " on" : "")} onClick={() => setTip(p)}>
            {p ? `Tip ${p}%` : "No tip"}
          </button>
        ))}
      </div>
      <div className="kv">
        <span>Each</span>
        <b className="num" style={{ fontSize: 28 }}>
          {fmtNum(Math.ceil((t / people) * 10) / 10)}
        </b>
      </div>
    </Card>
  );
}

export function Dates() {
  const today = iso(new Date());
  const [a, setA] = useState(today);
  const [b, setB] = useState(addDays(today, 30));
  const [n, setN] = useState("90");
  const d = daysBetween(a, b);
  const plus = addDays(today, Number(n) || 0);
  return (
    <Card title="Days" icon="today">
      <div className="grid2">
        <Field label="From">
          <input className="input" type="date" value={a} onChange={(e) => setA(e.target.value)} />
        </Field>
        <Field label="To">
          <input className="input" type="date" value={b} onChange={(e) => setB(e.target.value)} />
        </Field>
      </div>
      <div className="kv">
        <span>Between</span>
        <b className="num">
          {d} days · {Math.floor(Math.abs(d) / 7)} weeks {Math.abs(d) % 7} days
        </b>
      </div>
      <div className="kv">
        <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
          Today +
          <input
            className="input num"
            value={n}
            onChange={(e) => setN(e.target.value.replace(/\D/g, ""))}
            style={{ width: 70, minHeight: 32, padding: "2px 8px" }}
            aria-label="Days to add"
          />
          days
        </span>
        <b>
          {new Date(plus + "T00:00").toLocaleDateString("en-GB", {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric",
          })}
        </b>
      </div>
    </Card>
  );
}

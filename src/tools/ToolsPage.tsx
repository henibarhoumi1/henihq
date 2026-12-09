import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { TodayTasks } from "@/todo/TodoPage";
import { useQueryClient } from "@tanstack/react-query";
import { Confirm, Field, Sheet } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { IconPicker, Thumb } from "@/components/Thumb";
import { toast } from "@/components/Toast";
import { useRows, useSettings } from "@/lib/api";
import { iso } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import { generate } from "@/vault/crypto";
import { addDays, dayRate, daysBetween, evaluate, fmtNum, vat } from "./calc";
import { ClockFace, timeIn, useNow } from "./Clock";

interface LinkRow {
  id: string;
  name: string;
  url: string;
  icon: string;
  position: number;
}

const store = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem("hq.tools." + k);
      return v ? (JSON.parse(v) as T) : d;
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem("hq.tools." + k, JSON.stringify(v));
    } catch {
      /* storage off */
    }
  },
};

export function ToolsPage() {
  const loc = useLocation();
  useEffect(() => {
    if (loc.hash) document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [loc.hash]);
  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Every day</div>
          <h1 className="big">To-do & tools</h1>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Link to="/todo" className="btn">
            <Icon name="today" size={16} />
            Calendar
          </Link>
          <button type="button" className="btn" onClick={() => window.dispatchEvent(new Event("hq:all"))}>
            <Icon name="grid" size={16} />
            Everything
          </button>
        </div>
      </div>
      <section className="panel" id="todo">
        <div className="pill-head">
          <h2 style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <Icon name="check" size={19} />
            To-do
          </h2>
          <Link to="/todo" className="small" style={{ fontWeight: 650 }}>
            Week & month ›
          </Link>
        </div>
        <TodayTasks limit={10} />
      </section>
      <div className="tools-top">
        <Clocks />
        <div className="desk-only">
          <QuickLinks />
        </div>
      </div>
      <div className="tools-grid">
        <Calculator />
        <Focus />
        <Converter />
        <Vat />
        <DayRate />
        <Scratch />
        <Split />
        <Dates />
        <Stopwatch />
        <Caption />
        <Passwords />
      </div>
    </>
  );
}

function Card({
  id,
  title,
  icon,
  children,
  wide,
}: {
  id?: string;
  title: string;
  icon: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <section id={id} className={"panel tool" + (wide ? " wide" : "")}>
      <div className="pill-head">
        <h2 style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <Icon name={icon} size={19} />
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

// ── Clock ────────────────────────────────────────────────────────────────────────────────────────
const ZONES = [
  ["Paris", "Europe/Paris"],
  ["London", "Europe/London"],
  ["Dubai", "Asia/Dubai"],
  ["New York", "America/New_York"],
  ["Los Angeles", "America/Los_Angeles"],
];
function Clocks() {
  const now = useNow(true);
  return (
    <section className="panel" style={{ flexDirection: "row", alignItems: "center", gap: 22, flexWrap: "wrap" }}>
      <ClockFace size={150} />
      <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0, flex: 1 }}>
        <span className="label">Tunis</span>
        <span className="num" style={{ fontSize: 46, fontWeight: 700, letterSpacing: "-0.04em", lineHeight: 1 }}>
          {timeIn(now)}
          <span style={{ fontSize: 20, marginLeft: 4 }}>{String(now.getSeconds()).padStart(2, "0")}</span>
        </span>
        <span style={{ fontWeight: 600 }}>
          {now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        </span>
        <div style={{ display: "flex", gap: "6px 14px", flexWrap: "wrap", marginTop: 8 }}>
          {ZONES.map(([n, tz]) => (
            <span key={tz} className="small num">
              <b>{timeIn(now, tz)}</b> {n}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── Quick links ──────────────────────────────────────────────────────────────────────────────────
function QuickLinks() {
  const links = useRows<LinkRow>("links", "position", true).data;
  const qc = useQueryClient();
  const [edit, setEdit] = useState<Partial<LinkRow> | null>(null);
  const [arrange, setArrange] = useState(false);
  async function move(i: number, d: number) {
    const l = [...(links ?? [])];
    const j = i + d;
    if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    await Promise.all(l.map((x, k) => supabase.from("links").update({ position: k }).eq("id", x.id)));
    qc.invalidateQueries({ queryKey: ["links"] });
  }
  return (
    <section className="panel">
      <div className="pill-head">
        <h2>Quick links</h2>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="btn small" onClick={() => setArrange(!arrange)}>
            {arrange ? "Done" : "Edit"}
          </button>
          <button type="button" className="btn small" onClick={() => setEdit({ name: "", url: "https://", icon: "" })}>
            <Icon name="plus" size={15} />
            Add
          </button>
        </div>
      </div>
      {links === undefined ? (
        <div className="skeleton" style={{ height: 96 }} />
      ) : (
        <div className="linkgrid">
          {links.map((l, i) =>
            arrange ? (
              <div key={l.id} className="linktile editing">
                <Thumb name={l.name} icon={l.icon} url={l.url} size={44} />
                <span>{l.name}</span>
                <span style={{ display: "flex", gap: 4 }}>
                  <button
                    type="button"
                    className="icon-btn sm"
                    onClick={() => move(i, -1)}
                    aria-label={`Move ${l.name} earlier`}
                  >
                    <Icon name="back" size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn sm"
                    onClick={() => setEdit(l)}
                    aria-label={`Edit ${l.name}`}
                  >
                    <Icon name="edit" size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn sm"
                    onClick={() => move(i, 1)}
                    aria-label={`Move ${l.name} later`}
                  >
                    <Icon name="chevron" size={14} />
                  </button>
                </span>
              </div>
            ) : (
              <a key={l.id} className="linktile" href={l.url} target="_blank" rel="noopener noreferrer">
                <Thumb name={l.name} icon={l.icon} url={l.url} size={52} />
                <span>{l.name}</span>
              </a>
            ),
          )}
        </div>
      )}
      {edit && <LinkSheet link={edit} onClose={() => setEdit(null)} />}
    </section>
  );
}

function LinkSheet({ link, onClose }: { link: Partial<LinkRow>; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState(link);
  const [err, setErr] = useState("");
  async function save() {
    let url = (v.url ?? "").trim();
    if (url && !/^(https?|mailto|tel):/.test(url)) url = "https://" + url;
    if (!v.name?.trim() || !/^(https?|mailto|tel):.+/.test(url)) return setErr("A name and a web address.");
    const row = { name: v.name.trim(), url, icon: v.icon ?? "" };
    must(
      v.id
        ? await supabase.from("links").update(row).eq("id", v.id)
        : await supabase.from("links").insert({ ...row, position: 99 }),
    );
    qc.invalidateQueries({ queryKey: ["links"] });
    toast("Saved");
    onClose();
  }
  return (
    <Sheet
      title={v.id ? "Edit link" : "New link"}
      onClose={onClose}
      foot={
        <>
          {v.id && (
            <Confirm
              onConfirm={async () => {
                must(await supabase.from("links").delete().eq("id", v.id!));
                qc.invalidateQueries({ queryKey: ["links"] });
                toast("Deleted");
                onClose();
              }}
            />
          )}
          <button type="button" className="btn dark" onClick={save}>
            Save
          </button>
        </>
      }
    >
      <Field label="Name">
        <input
          className="input"
          value={v.name ?? ""}
          onChange={(e) => setV({ ...v, name: e.target.value })}
          autoFocus
          placeholder="Behance"
        />
      </Field>
      <Field label="Address">
        <input
          className="input"
          inputMode="url"
          value={v.url ?? ""}
          onChange={(e) => setV({ ...v, url: e.target.value })}
          placeholder="https://"
        />
      </Field>
      <IconPicker
        value={v.icon ?? ""}
        name={v.name ?? ""}
        url={v.url}
        onChange={(icon) => setV({ ...v, icon })}
        label="Icon (the site's own icon is used if you don't add one)"
      />
      {err && <p className="err">{err}</p>}
    </Sheet>
  );
}

// ── Calculator ───────────────────────────────────────────────────────────────────────────────────
function Calculator() {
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
          <div className="num" style={{ fontSize: 34, fontWeight: 700, letterSpacing: "-0.03em", textAlign: "right" }}>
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

// ── Focus timer ──────────────────────────────────────────────────────────────────────────────────
interface FocusState {
  mode: "focus" | "short" | "long";
  ends: number | null;
  left: number;
  done: Record<string, number>;
}
const LEN = { focus: 25 * 60, short: 5 * 60, long: 15 * 60 };
function beep() {
  try {
    const a = new AudioContext();
    const o = a.createOscillator();
    const g = a.createGain();
    o.connect(g);
    g.connect(a.destination);
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.3, a.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 1.2);
    o.start();
    o.stop(a.currentTime + 1.3);
  } catch {
    /* no audio */
  }
}
function Focus() {
  const [st, setSt] = useState<FocusState>(() =>
    store.get("focus", { mode: "focus", ends: null, left: LEN.focus, done: {} }),
  );
  const now = useNow(true);
  const left = st.ends ? Math.max(0, Math.round((st.ends - now.getTime()) / 1000)) : st.left;
  const today = iso(now);
  const save = (s: FocusState) => {
    setSt(s);
    store.set("focus", s);
  };
  useEffect(() => {
    if (st.ends && left === 0) {
      beep();
      const done = st.mode === "focus" ? { ...st.done, [today]: (st.done[today] ?? 0) + 1 } : st.done;
      const next = st.mode === "focus" ? ((done[today] ?? 0) % 4 === 0 ? "long" : "short") : "focus";
      save({ mode: next, ends: null, left: LEN[next], done });
      toast(st.mode === "focus" ? "Focus done. Take a break." : "Break over. Back to it.");
    }
     
  }, [left, st.ends]);
  useEffect(() => {
    if (!st.ends) return;
    const t = document.title;
    document.title = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} · ${st.mode === "focus" ? "Focus" : "Break"}`;
    return () => {
      document.title = t;
    };
  }, [left, st.ends, st.mode]);
  const total = LEN[st.mode];
  const pct = 1 - left / total;
  const R = 54,
    C = 2 * Math.PI * R;
  return (
    <Card id="focus" title="Focus timer" icon="timer">
      <div className="seg" role="group" aria-label="Mode">
        {(["focus", "short", "long"] as const).map((m) => (
          <button
            key={m}
            type="button"
            className={st.mode === m ? "on" : ""}
            onClick={() => save({ ...st, mode: m, ends: null, left: LEN[m] })}
          >
            {m === "focus" ? "Focus 25" : m === "short" ? "Break 5" : "Long 15"}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
        <svg
          viewBox="0 0 120 120"
          width="132"
          height="132"
          role="img"
          aria-label={`${Math.ceil(left / 60)} minutes left`}
        >
          <circle cx="60" cy="60" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
          <circle
            cx="60"
            cy="60"
            r={R}
            fill="none"
            stroke={st.mode === "focus" ? "#cbbef6" : "#b9f2cf"}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${C * pct} ${C}`}
            transform="rotate(-90 60 60)"
            style={{ transition: "stroke-dasharray 1s linear" }}
          />
          <text
            x="60"
            y="68"
            textAnchor="middle"
            fill="#fff"
            fontSize="24"
            fontWeight="700"
            style={{ fontFamily: "var(--sans)", fontVariantNumeric: "tabular-nums" }}
          >
            {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
          </text>
        </svg>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", gap: 8 }}>
            {st.ends ? (
              <button type="button" className="btn dark" onClick={() => save({ ...st, ends: null, left })}>
                <Icon name="pause" size={16} />
                Pause
              </button>
            ) : (
              <button
                type="button"
                className="btn dark"
                onClick={() => save({ ...st, ends: Date.now() + left * 1000 })}
              >
                <Icon name="play" size={16} />
                {left < total ? "Resume" : "Start"}
              </button>
            )}
            <button
              type="button"
              className="btn"
              onClick={() => save({ ...st, ends: null, left: total })}
              aria-label="Reset"
            >
              <Icon name="reset" size={16} />
            </button>
          </div>
          <span className="small">
            {st.done[today] ?? 0} focus block{(st.done[today] ?? 0) === 1 ? "" : "s"} today · keeps running if you leave
            this page
          </span>
        </div>
      </div>
    </Card>
  );
}

// ── Money tools ──────────────────────────────────────────────────────────────────────────────────
function Converter() {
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
          style={{ fontSize: 22, fontWeight: 700, flex: 1, minWidth: 0 }}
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
          <div key={c} style={{ display: "flex", justifyContent: "space-between", fontSize: 18 }}>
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

function Vat() {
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

function DayRate() {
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
          <span className="num" style={{ fontSize: 30, fontWeight: 700 }}>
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

function Split() {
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
        <b className="num" style={{ fontSize: 24 }}>
          {fmtNum(Math.ceil((t / people) * 10) / 10)}
        </b>
      </div>
    </Card>
  );
}

function Dates() {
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

function Stopwatch() {
  const [start, setStart] = useState<number | null>(null);
  const [acc, setAcc] = useState(0);
  const [laps, setLaps] = useState<number[]>([]);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!start) return;
    let r = 0;
    const f = () => {
      tick((x) => x + 1);
      r = requestAnimationFrame(f);
    };
    r = requestAnimationFrame(f);
    return () => cancelAnimationFrame(r);
  }, [start]);
  const ms = acc + (start ? Date.now() - start : 0);
  const show = (t: number) =>
    `${String(Math.floor(t / 60000)).padStart(2, "0")}:${String(Math.floor(t / 1000) % 60).padStart(2, "0")}.${String(Math.floor(t / 10) % 100).padStart(2, "0")}`;
  return (
    <Card title="Stopwatch" icon="clock">
      <span className="num" style={{ fontSize: 40, fontWeight: 700, letterSpacing: "-0.03em" }}>
        {show(ms)}
      </span>
      <div style={{ display: "flex", gap: 8 }}>
        {start ? (
          <button
            type="button"
            className="btn dark"
            onClick={() => {
              setAcc(ms);
              setStart(null);
            }}
          >
            Stop
          </button>
        ) : (
          <button type="button" className="btn dark" onClick={() => setStart(Date.now())}>
            Start
          </button>
        )}
        <button type="button" className="btn" disabled={!start} onClick={() => setLaps([ms, ...laps])}>
          Lap
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setStart(null);
            setAcc(0);
            setLaps([]);
          }}
        >
          Reset
        </button>
      </div>
      {laps.map((l, i) => (
        <div key={i} className="kv small">
          <span>Lap {laps.length - i}</span>
          <span className="num">{show(l)}</span>
        </div>
      ))}
    </Card>
  );
}

// ── Words ────────────────────────────────────────────────────────────────────────────────────────
function Scratch() {
  const [t, setT] = useState(() => store.get("scratch", ""));
  const qc = useQueryClient();
  useEffect(() => {
    const h = setTimeout(() => store.set("scratch", t), 300);
    return () => clearTimeout(h);
  }, [t]);
  async function toBrain() {
    if (!t.trim()) return;
    must(
      await supabase
        .from("notes")
        .insert({ kind: "thought", title: t.trim().split("\n")[0].slice(0, 120), body: t.trim() }),
    );
    qc.invalidateQueries({ queryKey: ["notes"] });
    setT("");
    toast("Sent to your Brain");
  }
  return (
    <Card title="Scratchpad" icon="edit">
      <textarea
        className="input"
        rows={6}
        value={t}
        onChange={(e) => setT(e.target.value)}
        placeholder="Numbers, a phone number, a thought. Kept on this device."
        aria-label="Scratchpad"
      />
      <div style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
        <button
          type="button"
          className="btn small"
          onClick={() => {
            void navigator.clipboard?.writeText(t);
            toast("Copied");
          }}
          disabled={!t}
        >
          <Icon name="copy" size={14} />
          Copy
        </button>
        <button type="button" className="btn small" onClick={toBrain} disabled={!t.trim()}>
          <Icon name="brain" size={14} />
          Send to Brain
        </button>
      </div>
    </Card>
  );
}

function Caption() {
  const [t, setT] = useState("");
  const words = t.trim() ? t.trim().split(/\s+/).length : 0;
  const tags = (t.match(/#[\p{L}\p{N}_]+/gu) ?? []).length;
  const limits: [string, number][] = [
    ["Instagram", 2200],
    ["TikTok", 4000],
    ["X", 280],
    ["YouTube title", 100],
  ];
  return (
    <Card title="Caption counter" icon="journal">
      <textarea
        className="input"
        rows={4}
        value={t}
        onChange={(e) => setT(e.target.value)}
        placeholder="Paste a caption"
        aria-label="Caption"
      />
      <span className="small num">
        {[...t].length} characters · {words} words · {tags} hashtags{tags > 30 ? " (Instagram allows 30)" : ""}
      </span>
      <div className="chips">
        {limits.map(([n, l]) => (
          <span key={n} className={"tag" + ([...t].length > l ? " down" : "")}>
            {n} {Math.max(0, l - [...t].length)} left
          </span>
        ))}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" className="btn small" onClick={() => setT(t.toUpperCase())}>
          UPPER
        </button>
        <button type="button" className="btn small" onClick={() => setT(t.toLowerCase())}>
          lower
        </button>
        <button
          type="button"
          className="btn small"
          onClick={() => setT(t.replace(/\b\p{L}/gu, (c) => c.toUpperCase()))}
        >
          Title Case
        </button>
      </div>
    </Card>
  );
}

function Passwords() {
  const [kind, setKind] = useState<"chars" | "words">("chars");
  const [p, setP] = useState(() => generate("chars"));
  return (
    <Card title="Password" icon="lock">
      <div className="seg" role="group" aria-label="Kind">
        {(
          [
            ["chars", "Random"],
            ["words", "Words"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            className={kind === k ? "on" : ""}
            onClick={() => {
              setKind(k);
              setP(generate(k));
            }}
          >
            {l}
          </button>
        ))}
      </div>
      <code
        style={{
          fontFamily: "var(--mono)",
          fontSize: 16,
          wordBreak: "break-all",
          padding: "12px 14px",
          borderRadius: 12,
          background: "var(--surface-2)",
        }}
      >
        {p}
      </code>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="btn small" onClick={() => setP(generate(kind))}>
          <Icon name="reset" size={14} />
          New
        </button>
        <button
          type="button"
          className="btn small dark"
          onClick={() => {
            void navigator.clipboard?.writeText(p);
            toast("Copied");
          }}
        >
          <Icon name="copy" size={14} />
          Copy
        </button>
      </div>
    </Card>
  );
}

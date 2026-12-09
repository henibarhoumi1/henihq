import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { toast } from "@/components/Toast";
import { iso } from "@/lib/money";
import { useNow } from "./Clock";
import { store, Card } from "./ui";

// ── Focus timer ──────────────────────────────────────────────────────────────────────────────────
export interface FocusState {
  mode: "focus" | "short" | "long";
  ends: number | null;
  left: number;
  done: Record<string, number>;
}

export const LEN = { focus: 25 * 60, short: 5 * 60, long: 15 * 60 };

export function beep() {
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

export function Focus() {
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
            stroke={st.mode === "focus" ? "var(--lilac)" : "var(--mint)"}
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

export function Stopwatch() {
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
      <span className="num" style={{ fontSize: "var(--t-title)", fontWeight: 700, letterSpacing: "-0.03em" }}>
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

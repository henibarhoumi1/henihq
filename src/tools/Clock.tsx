import { useEffect, useState } from "react";

/** The current time, ticking. One timer for the whole app, aligned to the minute (or second). */
export function useNow(everySecond = false) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let t: number;
    const tick = () => {
      const d = new Date();
      setNow(d);
      t = window.setTimeout(
        tick,
        everySecond ? 1000 - d.getMilliseconds() : 60000 - d.getSeconds() * 1000 - d.getMilliseconds(),
      );
    };
    t = window.setTimeout(
      tick,
      everySecond ? 1000 - new Date().getMilliseconds() : 60000 - new Date().getSeconds() * 1000,
    );
    return () => window.clearTimeout(t);
  }, [everySecond]);
  return now;
}

export const timeIn = (d: Date, tz?: string, seconds = false) =>
  d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: seconds ? "2-digit" : undefined,
    timeZone: tz,
  });

export function Clock({ compact = false }: { compact?: boolean }) {
  const now = useNow(!compact);
  if (compact)
    return (
      <span className="label num" style={{ display: "block" }}>
        {timeIn(now)} · {now.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
      </span>
    );
  return <span className="num">{timeIn(now, undefined, true)}</span>;
}

/** A round clock face with smooth hands. */
export function ClockFace({ size = 180 }: { size?: number }) {
  const now = useNow(true);
  const s = now.getSeconds(),
    m = now.getMinutes() + s / 60,
    h = (now.getHours() % 12) + m / 60;
  const hand = (deg: number, len: number, w: number, color: string) => (
    <line
      x1="50"
      y1="50"
      x2={50 + len * Math.sin((deg * Math.PI) / 180)}
      y2={50 - len * Math.cos((deg * Math.PI) / 180)}
      stroke={color}
      strokeWidth={w}
      strokeLinecap="round"
    />
  );
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={`It's ${timeIn(now)}`}>
      <circle cx="50" cy="50" r="48" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.12)" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i * 30 * Math.PI) / 180;
        return (
          <line
            key={i}
            x1={50 + 41 * Math.sin(a)}
            y1={50 - 41 * Math.cos(a)}
            x2={50 + (i % 3 ? 44 : 45.5) * Math.sin(a)}
            y2={50 - (i % 3 ? 44 : 45.5) * Math.cos(a)}
            stroke={i % 3 ? "rgba(255,255,255,0.35)" : "#fff"}
            strokeWidth={i % 3 ? 0.8 : 1.6}
            strokeLinecap="round"
          />
        );
      })}
      {hand(h * 30, 24, 3, "#fff")}
      {hand(m * 6, 35, 2, "#fff")}
      {hand(s * 6, 39, 0.8, "var(--lilac)")}
      <circle cx="50" cy="50" r="2.2" fill="var(--lilac)" />
    </svg>
  );
}

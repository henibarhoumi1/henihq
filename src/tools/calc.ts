// Small, exact tools: the calculator's arithmetic, rates and dates. Pure functions, tested.

/** Works out "12 + 3 × (4 − 1) ÷ 2", "250 × 19%", "-3 + 2". Returns null when it doesn't parse. */
export function evaluate(src: string): number | null {
  const s = src.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/,/g, ".").replace(/\s+/g, "");
  if (!s) return null;
  let i = 0;
  const peek = () => s[i];
  function num(): number | null {
    const m = /^\d*\.?\d+(e[+-]?\d+)?/i.exec(s.slice(i));
    if (!m) return null;
    i += m[0].length;
    let v = Number(m[0]);
    if (peek() === "%") {
      i++;
      v /= 100;
    }
    return v;
  }
  function factor(): number | null {
    if (peek() === "-") {
      i++;
      const v = factor();
      return v == null ? null : -v;
    }
    if (peek() === "+") {
      i++;
      return factor();
    }
    if (peek() === "(") {
      i++;
      const v = expr();
      if (peek() !== ")") return null;
      i++;
      if (peek() === "%") {
        i++;
        return v == null ? null : v / 100;
      }
      return v;
    }
    return num();
  }
  function term(): number | null {
    let v = factor();
    while (v != null && (peek() === "*" || peek() === "/")) {
      const op = s[i++];
      const r = factor();
      if (r == null) return null;
      v = op === "*" ? v * r : r === 0 ? NaN : v / r;
    }
    return v;
  }
  function expr(): number | null {
    let v = term();
    while (v != null && (peek() === "+" || peek() === "-")) {
      const op = s[i++];
      // "200 + 10%" means 200 plus 10% of 200, as on a pocket calculator.
      const start = i;
      const r = term();
      if (r == null) return null;
      const pct =
        s.slice(start, i).endsWith("%") && !s.slice(start, i).includes("*") && !s.slice(start, i).includes("/");
      const add = pct ? v * r : r;
      v = op === "+" ? v + add : v - add;
    }
    return v;
  }
  const v = expr();
  if (v == null || i !== s.length || !Number.isFinite(v)) return null;
  return Math.round(v * 1e10) / 1e10;
}

export const fmtNum = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 10 }).format(n);

/** Price with and without VAT. */
export function vat(amount: number, rate: number, includes: boolean) {
  const ht = includes ? amount / (1 + rate / 100) : amount;
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  return { ht: r3(ht), tax: r3((ht * rate) / 100), ttc: r3(ht * (1 + rate / 100)) };
}

/** What to charge a day so a month pays what you want after costs and taxes. */
export function dayRate(o: { net: number; costs: number; taxPct: number; days: number; hours: number }) {
  if (!(o.days > 0)) return { day: 0, hour: 0, gross: 0 };
  const gross = (o.net + o.costs) / Math.max(0.01, 1 - o.taxPct / 100);
  const day = gross / o.days;
  return { gross: Math.round(gross), day: Math.round(day), hour: o.hours > 0 ? Math.round(day / o.hours) : 0 };
}

/** Whole days from a to b (negative when b is earlier), by calendar date. */
export function daysBetween(a: string, b: string): number {
  const d = (x: string) => {
    const [y, m, dd] = x.split("-").map(Number);
    return Date.UTC(y, m - 1, dd);
  };
  return Math.round((d(b) - d(a)) / 864e5);
}
export function addDays(a: string, n: number): string {
  const [y, m, d] = a.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

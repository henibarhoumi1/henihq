import { describe, expect, it } from "vitest";
import type { Recurring } from "@/lib/api";
import type { Entry } from "@/lib/money";
import { afford, checks, forecast, summary } from "./forecast";

const e = (p: Partial<Entry>): Entry => ({
  id: Math.random().toString(),
  kind: "out",
  status: "planned",
  title: "x",
  amount: 0,
  currency: "TND",
  rate_to_tnd: 1,
  account_id: null,
  to_account_id: null,
  to_amount: null,
  category_id: null,
  hat: "personal",
  contact_id: null,
  method: "",
  due_on: null,
  done_on: null,
  note: "",
  receipts: [],
  invoice_id: null,
  ...p,
});
const r = (p: Partial<Recurring>): Recurring => ({
  id: "r",
  title: "Rent",
  kind: "out",
  amount: 1000,
  currency: "TND",
  account_id: null,
  category_id: null,
  hat: "personal",
  every: "month",
  next_on: "2027-01-01",
  active: true,
  subscription: false,
  cancel_by: null,
  note: "",
  ...p,
});

describe("forecast", () => {
  const pts = forecast({
    start: 5000,
    today: "2026-12-09",
    days: 60,
    fx: { EUR: 3.4 },
    planned: [
      e({ kind: "in", title: "Atlas", amount: 4000, due_on: "2026-12-15" }),
      e({ title: "Late bill", amount: 200, due_on: "2026-12-01" }),
      e({ kind: "transfer", amount: 999, due_on: "2026-12-10" }),
      e({ title: "Adobe", amount: 30, currency: "EUR", rate_to_tnd: 3.4, due_on: "2026-12-20" }),
    ],
    recurring: [r({}), r({ id: "s", title: "Netflix", amount: 12, currency: "EUR", next_on: "2026-12-28" })],
  });
  it("starts today with late items counted now", () => {
    expect(pts[0]).toMatchObject({ day: "2026-12-09", balance: 4800, out: 200 });
    expect(pts).toHaveLength(61);
  });
  it("adds planned and recurring on their days, ignores transfers", () => {
    expect(pts.find((p) => p.day === "2026-12-10")!.balance).toBe(4800);
    expect(pts.find((p) => p.day === "2026-12-15")!.balance).toBe(8800);
    expect(pts.find((p) => p.day === "2026-12-20")!.balance).toBe(8698);
    expect(pts.find((p) => p.day === "2027-01-01")!.out).toBe(1000);
    // Netflix 28 Dec and 28 Jan (40.8 each), rent 1 Jan and 1 Feb.
    expect(pts[pts.length - 1]).toMatchObject({ day: "2027-02-07", balance: 6616.4 });
  });
  it("sums it up", () => {
    const s = summary(pts)!;
    expect(s.low.balance).toBe(4800);
    expect(s.inn).toBe(4000);
    expect(s.net).toBe(1616.4);
  });
  it("answers can I afford it", () => {
    expect(afford(pts, 3000, "2026-12-16", 1000)!.verdict).toBe("yes");
    expect(afford(pts, 6000, "2026-12-16", 1000)!.verdict).toBe("tight");
    expect(afford(pts, 9000, "2026-12-16", 1000)!.verdict).toBe("no");
  });
});

describe("money checks", () => {
  const base = {
    liquid: 3000,
    savings: 0,
    avgOut: 2000,
    avgIn: 2500,
    monthsOfData: 6,
    rateThisMonth: 10,
    rate3: 15,
    low: null,
    buffer: 500,
    lateIn: [],
    subsMonthly: 100,
    spikes: [],
    topShare: null,
    taxPct: 20,
    incomeYtd: 30000,
    taxSaved: 0,
    emergencyMonths: 6,
  };
  it("flags a thin emergency fund and unsaved taxes first", () => {
    const c = checks(base);
    expect(c[0]).toMatchObject({ id: "emergency", level: "act" });
    expect(c.find((x) => x.id === "tax")!.title).toContain("6,000");
  });
  it("puts a coming crunch and late money at the top", () => {
    const c = checks({
      ...base,
      low: { day: "2026-12-20", balance: 200, inn: 0, out: 0, items: [] },
      lateIn: [{ title: "Lumen", amount: 3900 }],
    });
    expect(
      c
        .slice(0, 2)
        .map((x) => x.id)
        .sort(),
    ).toEqual(["crunch", "late"]);
  });
  it("says good things plainly", () => {
    const c = checks({ ...base, savings: 14000, rate3: 25, taxSaved: 6000 });
    expect(c.filter((x) => x.level === "good").map((x) => x.id)).toEqual(["emergency", "rate", "tax"]);
  });
});

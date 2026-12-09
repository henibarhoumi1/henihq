import { describe, expect, it } from "vitest";
import { goalPace, monthTotals, neededMonthly, rebalance, safeToSpend, type Bucket, type Entry } from "./money";

const e = (p: Partial<Entry>): Entry => ({
  id: Math.random().toString(),
  kind: "out",
  status: "done",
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

describe("rebalance", () => {
  const b: Bucket[] = [
    { name: "Rent", pct: 22, locked: true },
    { name: "Food", pct: 12 },
    { name: "Gear", pct: 10 },
    { name: "Savings", pct: 20 },
    { name: "Fun", pct: 36 },
  ];
  it("keeps the total at 100 and never moves a locked bucket", () => {
    for (const v of [0, 5, 30, 60, 78, 90]) {
      const n = rebalance(b, 3, v);
      expect(n.reduce((s, x) => s + x.pct, 0)).toBe(100);
      expect(n[0].pct).toBe(22);
      expect(n.every((x) => x.pct >= 0)).toBe(true);
    }
  });
  it("caps a slider at what the locked buckets leave", () => {
    expect(rebalance(b, 1, 95)[1].pct).toBe(78);
  });
  it("spreads evenly when the others are all at zero", () => {
    const z: Bucket[] = [
      { name: "a", pct: 100 },
      { name: "b", pct: 0 },
      { name: "c", pct: 0 },
    ];
    const n = rebalance(z, 0, 40);
    expect(n.map((x) => x.pct)).toEqual([40, 30, 30]);
  });
});

describe("month and safe to spend", () => {
  const today = "2026-12-09";
  const list = [
    e({ kind: "in", amount: 1000, currency: "EUR", rate_to_tnd: 3.4, done_on: "2026-12-02" }),
    e({ kind: "out", amount: 500, done_on: "2026-12-03" }),
    e({ kind: "transfer", amount: 999, done_on: "2026-12-03" }),
    e({ kind: "in", status: "planned", amount: 4200, due_on: "2026-12-15", title: "Atlas" }),
    e({ kind: "out", status: "planned", amount: 1320, due_on: "2026-12-12" }),
    e({ kind: "out", status: "planned", amount: 700, due_on: "2026-12-20" }),
  ];
  it("adds the month in TND and leaves transfers out", () => {
    expect(monthTotals(list, "2026-12-01", "2026-12-31")).toEqual({
      inn: 3400,
      out: 500,
      expectedIn: 4200,
      billsLeft: 2020,
    });
  });
  it("counts only bills before the next payment", () => {
    const s = safeToSpend({ totalTnd: 3500, planned: list, today, buffer: 300, savingsStillToSet: 40 });
    expect(s).toEqual({ amount: 1840, until: "2026-12-15", untilTitle: "Atlas" });
  });
  it("never goes below zero", () => {
    expect(safeToSpend({ totalTnd: 100, planned: list, today, buffer: 300, savingsStillToSet: 0 }).amount).toBe(0);
  });
});

describe("goals", () => {
  it("projects from the last six months", () => {
    const g = goalPace(30000, 12300, [{ amount: 6000, on_date: "2026-10-01" }], "2026-12-09");
    expect(g.monthly).toBe(1000);
    expect(g.eta).toBe("2028-06-09");
  });
  it("works out what a date needs", () => {
    expect(neededMonthly(12300, "2028-01-01", "2026-12-09")).toBe(946.154);
  });
});

import { lastMonths, monthlySeries, nextDate } from "./money";
describe("dashboard", () => {
  it("lists months and adds them up", () => {
    const m = lastMonths(3, new Date(2026, 0, 15));
    expect(m).toEqual(["2025-11", "2025-12", "2026-01"]);
    const s = monthlySeries(
      [
        e({ kind: "in", amount: 100, done_on: "2025-12-03" }),
        e({ kind: "out", amount: 40, done_on: "2025-12-09" }),
        e({ kind: "in", amount: 9, done_on: "2024-01-01" }),
      ],
      m,
    );
    expect(s[1]).toEqual({ month: "2025-12", inn: 100, out: 40, net: 60 });
  });
  it("moves recurring bills forward", () => {
    expect(nextDate("2026-01-31", "month")).toBe("2026-02-28");
    expect(nextDate("2026-12-15", "month")).toBe("2027-01-15");
    expect(nextDate("2026-12-29", "week")).toBe("2027-01-05");
    expect(nextDate("2024-02-29", "year")).toBe("2025-02-28");
  });
});

import { fmtExact, fmtFull } from "./money";
describe("amounts", () => {
  it("shows decimals only when they mean something", () => {
    expect(fmtExact(12480, "TND")).toBe("12,480");
    expect(fmtExact(210.5, "TND")).toBe("210.500");
    expect(fmtExact(12.99, "EUR")).toBe("12.99");
    expect(fmtExact(95, "EUR")).toBe("95");
  });
  it("keeps every decimal on documents", () => {
    expect(fmtFull(12480, "TND")).toBe("12,480.000");
  });
});

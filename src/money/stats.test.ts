import { describe, expect, it } from "vitest";
import type { Entry } from "@/lib/money";
import { bestWorst, change, daysUntil, groupBy, perMonth, periodOf, totals } from "./stats";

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
  done_on: "2026-12-05",
  note: "",
  receipts: [],
  invoice_id: null,
  ...p,
});

describe("money statistics", () => {
  it("finds month, quarter and year", () => {
    const d = new Date(2026, 11, 9);
    expect(periodOf("month", d)).toMatchObject({ from: "2026-12-01", to: "2026-12-31", label: "December 2026" });
    expect(periodOf("month", d, -1)).toMatchObject({ from: "2026-11-01", to: "2026-11-30" });
    expect(periodOf("quarter", d)).toMatchObject({
      from: "2026-10-01",
      to: "2026-12-31",
      label: "Q4 2026",
      months: ["2026-10", "2026-11", "2026-12"],
    });
    expect(periodOf("quarter", d, -2).label).toBe("Q2 2026");
    expect(periodOf("year", d, -1)).toMatchObject({ from: "2025-01-01", to: "2025-12-31", label: "2025" });
  });
  it("leaves transfers and planned entries out", () => {
    const list = [
      e({ kind: "in", amount: 1000 }),
      e({ amount: 300 }),
      e({ kind: "transfer", amount: 500 }),
      e({ status: "planned", amount: 99, done_on: null }),
      e({ amount: 100, currency: "EUR", rate_to_tnd: 3.4 }),
    ];
    expect(totals(list, "2026-12-01", "2026-12-31")).toEqual({ inn: 1000, out: 640, kept: 360, rate: 36 });
  });
  it("groups with shares", () => {
    const list = [
      e({ amount: 300, category_id: "food" }),
      e({ amount: 100, category_id: "gear" }),
      e({ amount: 100, category_id: "food" }),
    ];
    const g = groupBy(list, "2026-12-01", "2026-12-31", "out", (x) => x.category_id);
    expect(g[0]).toEqual({ key: "food", total: 400, share: 80, count: 2 });
    expect(g[1].share).toBe(20);
  });
  it("compares and ranks months", () => {
    expect(change(150, 100)).toBe(50);
    expect(change(50, 0)).toBeNull();
    const list = [
      e({ kind: "in", amount: 2000, done_on: "2026-10-03" }),
      e({ amount: 500, done_on: "2026-10-04" }),
      e({ kind: "in", amount: 800, done_on: "2026-11-03" }),
      e({ amount: 1200, done_on: "2026-11-09" }),
    ];
    const bw = bestWorst(list, ["2026-09", "2026-10", "2026-11"])!;
    expect(bw.best.month).toBe("2026-10");
    expect(bw.worst.month).toBe("2026-11");
    expect(bw.avgOut).toBe(850);
    expect(bw.months).toBe(2);
  });
  it("monthly cost and days left", () => {
    expect(perMonth({ amount: 120, every: "year" })).toBe(10);
    expect(perMonth({ amount: 10, every: "week" })).toBe(43.333);
    expect(daysUntil("2026-12-14", "2026-12-09")).toBe(5);
    expect(daysUntil("2027-01-01", "2026-12-31")).toBe(1);
  });
});

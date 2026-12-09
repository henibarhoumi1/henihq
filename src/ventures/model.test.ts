import { describe, expect, it } from "vitest";
import { economics, projection, readiness, unitCost, type Venture } from "./model";

const v: Venture = {
  id: "v",
  name: "Candles",
  pitch: "",
  stage: "idea",
  icon: "",
  created_at: "",
  updated_at: "",
  answers: {},
  steps: [],
  costs: [
    { id: "1", name: "Moulds and wax stock", kind: "startup", amount: 3000 },
    { id: "2", name: "Workshop", kind: "monthly", amount: 600 },
    { id: "3", name: "Ads", kind: "monthly", amount: 400 },
  ],
  model: {
    price: 50,
    feesPct: 10,
    taxPct: 20,
    unitsLow: 20,
    unitsMid: 60,
    unitsHigh: 120,
    growthPct: 0,
    materials: [
      { id: "a", name: "Wax", qty: 10, cost: 8 },
      { id: "b", name: "Jars", qty: 10, cost: 4 },
    ],
    batch: 10,
    laborMin: 15,
    hourly: 20,
  },
};

describe("business machine", () => {
  it("unit cost from production", () => {
    expect(unitCost(v.model)).toEqual({ materials: 12, labor: 5, total: 17 });
  });
  it("break-even, margins and scenarios", () => {
    const e = economics(v);
    expect(e.fixed).toBe(1000);
    expect(e.startup).toBe(3000);
    expect(e.perUnit).toBe(28); // 50 − 17 − 5 fees
    expect(e.breakEven).toBe(36); // 1000 / 28 = 35.7
    expect(e.marginPct).toBe(56);
    expect(e.scenarios[1]).toMatchObject({ units: 60, revenue: 3000, profitBeforeTax: 680, tax: 136, profit: 544 });
    expect(e.scenarios[0].profit).toBe(-440); // loss, no tax
    expect(e.payback).toBe(6); // 3000 / 544 = 5.5
  });
  it("a manual unit cost wins over production", () => {
    expect(economics({ ...v, model: { ...v.model, varCost: 30 } }).perUnit).toBe(15);
  });
  it("cash over twelve months starts in the hole", () => {
    const p = projection(v);
    expect(p[0].cash).toBe(-2456);
    expect(p[11].cash).toBe(3528);
  });
  it("readiness lists what's missing", () => {
    const r = readiness(v);
    expect(r.pct).toBeLessThan(50);
    expect(r.gaps).toContain("Write the next concrete step.");
  });
});

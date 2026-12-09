import { describe, expect, it } from "vitest";
import { addDays, dayRate, daysBetween, evaluate, vat } from "./calc";

describe("calculator", () => {
  it("follows the order of operations", () => {
    expect(evaluate("12 + 3 × (4 − 1) ÷ 2")).toBe(16.5);
    expect(evaluate("-3 + 2")).toBe(-1);
    expect(evaluate("2*(3+4)")).toBe(14);
    expect(evaluate("0.1+0.2")).toBe(0.3);
    expect(evaluate("1,5 × 2")).toBe(3);
  });
  it("does percentages like a pocket calculator", () => {
    expect(evaluate("250 × 19%")).toBe(47.5);
    expect(evaluate("200 + 10%")).toBe(220);
    expect(evaluate("200 - 25%")).toBe(150);
    expect(evaluate("50%")).toBe(0.5);
  });
  it("refuses nonsense", () => {
    expect(evaluate("2 +")).toBeNull();
    expect(evaluate("(2")).toBeNull();
    expect(evaluate("1/0")).toBeNull();
    expect(evaluate("")).toBeNull();
  });
});

describe("rates and dates", () => {
  it("VAT both ways", () => {
    expect(vat(1000, 19, false)).toEqual({ ht: 1000, tax: 190, ttc: 1190 });
    expect(vat(1190, 19, true)).toEqual({ ht: 1000, tax: 190, ttc: 1190 });
  });
  it("day rate", () => {
    expect(dayRate({ net: 4000, costs: 800, taxPct: 20, days: 12, hours: 8 })).toEqual({
      gross: 6000,
      day: 500,
      hour: 63,
    });
  });
  it("days", () => {
    expect(daysBetween("2026-12-09", "2027-01-01")).toBe(23);
    expect(addDays("2026-12-25", 10)).toBe("2027-01-04");
  });
});

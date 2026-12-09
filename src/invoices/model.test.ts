import { describe, expect, it } from "vitest";
import { defaultTaxes, totals } from "./model";

describe("invoice totals", () => {
  it("adds VAT on taxed lines only, then the stamp", () => {
    const t = totals(
      [
        { label: "Direction", qty: 2, unit: 1200 },
        { label: "Location paid for the client", qty: 1, unit: 300, taxed: false },
      ],
      [
        { label: "VAT 19%", kind: "rate", value: 19 },
        { label: "Stamp", kind: "fixed", value: 1 },
      ],
    );
    expect(t.subtotal).toBe(2700);
    expect(t.taxes[0].amount).toBe(456);
    expect(t.total).toBe(3157);
  });
  it("takes withholding off the total incl. taxes", () => {
    const t = totals(
      [{ label: "Shoot", qty: 1, unit: 1000 }],
      [
        { label: "VAT", kind: "rate", value: 19 },
        { label: "RS 3%", kind: "withhold", value: 3 },
      ],
    );
    expect(t.gross).toBe(1190);
    expect(t.taxes[1].amount).toBe(35.7);
    expect(t.total).toBe(1154.3);
  });
  it("keeps millimes exact", () => {
    expect(totals([{ label: "a", qty: 3, unit: 0.333 }], []).total).toBe(0.999);
  });
  it("adds no Tunisian taxes to foreign-currency invoices", () => {
    expect(defaultTaxes("EUR", true, 19, 1, "en")).toEqual([]);
    expect(defaultTaxes("TND", false, 19, 1, "fr")).toEqual([{ label: "Timbre fiscal", kind: "fixed", value: 1 }]);
  });
});

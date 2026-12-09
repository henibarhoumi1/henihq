import { describe, expect, it } from "vitest";
import { addDays, dueContacts, dueLeads, fill, waNumber, type Lead } from "./model";

const lead = (p: Partial<Lead>): Lead => ({
  id: Math.random().toString(),
  name: "x",
  company: "",
  contact_id: null,
  email: "",
  phone: "",
  instagram: "",
  source: "other",
  stage: "contacted",
  kind: "",
  value: null,
  currency: "TND",
  hat: "freelance",
  next_on: null,
  next_action: "",
  notes: "",
  lost_reason: "",
  log: [],
  won_on: null,
  created_at: "",
  updated_at: "",
  ...p,
});

describe("work", () => {
  it("finds who's due", () => {
    const l = [
      lead({ name: "late", next_on: "2026-12-01" }),
      lead({ name: "later", next_on: "2026-12-20" }),
      lead({ name: "new", stage: "new" }),
      lead({ name: "won", stage: "won", next_on: "2026-12-01" }),
    ];
    expect(dueLeads(l, "2026-12-09").map((x) => x.name)).toEqual(["new", "late"]);
  });
  it("keeps in touch on rhythm", () => {
    const c = [
      { n: "a", keep_in_touch_days: 30, last_contact_on: "2026-10-01" },
      { n: "b", keep_in_touch_days: 30, last_contact_on: "2026-12-01" },
      { n: "c", keep_in_touch_days: null, last_contact_on: null },
    ];
    expect(dueContacts(c, "2026-12-09").map((x) => [x.n, x.daysOver])).toEqual([["a", 39]]);
  });
  it("fills templates and phone numbers", () => {
    expect(fill("Hi {first} at {company}", { name: "Sarra Mansour", company: "Atlas" })).toBe("Hi Sarra at Atlas");
    expect(waNumber("26191555")).toBe("21626191555");
    expect(waNumber("+216 26 191 555")).toBe("21626191555");
    expect(waNumber("0033 6 12 34 56 78")).toBe("33612345678");
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });
});

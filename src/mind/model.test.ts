import { describe, expect, it } from "vitest";
import { label, patterns, tagsIn, type Checkin } from "./model";

const day = (i: number) => `2026-11-${String(i).padStart(2, "0")}`;
const c = (i: number, p: Partial<Checkin>): Checkin => ({
  day: day(i),
  mood: 3,
  energy: null,
  anxiety: null,
  sleep: 7,
  habits: {},
  note: "",
  ...p,
});

describe("mind", () => {
  it("reads tags and labels", () => {
    expect(tagsIn("A film about #boxing and #Medina, #boxing again")).toEqual(["boxing", "medina"]);
    expect(label({ title: "", body: "First line\nsecond" })).toBe("First line");
  });
  it("speaks only when there's a real gap with enough days", () => {
    const list = [
      ...[1, 2, 3, 4].map((i) => c(i, { sleep: 5, mood: 2 })),
      ...[5, 6, 7, 8].map((i) => c(i, { sleep: 8, mood: 4 })),
    ];
    const out = patterns(list, new Set(), {}, {});
    expect(out).toEqual([
      "On days after under 6 hours of sleep your mood averaged 2, against 4 on days after 7 or more.",
    ]);
    expect(patterns(list.slice(0, 6), new Set(), {}, {})).toEqual([]);
  });
  it("looks at a habit the day before", () => {
    const list = Array.from({ length: 12 }, (_, k) =>
      c(k + 1, { habits: { s: k % 2 === 0 ? 1 : 0 }, mood: k % 2 === 1 ? 2 : 4, sleep: null }),
    );
    expect(patterns(list, new Set(), {}, { s: "S" })[0]).toBe(
      "On days after a day with S your mood averaged 2, against 4 on days after a day without.",
    );
  });
});

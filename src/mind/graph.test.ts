import { describe, expect, it } from "vitest";
import { build, communities, insights, layout, nameGroups, timeline, words } from "./graph";
import type { Note } from "./model";

const note = (id: string, title: string, p: Partial<Note> = {}): Note => ({
  id,
  kind: "idea",
  title,
  body: "",
  tags: [],
  people: [],
  pinned: false,
  status: "",
  review_on: null,
  outcome: "",
  grade: null,
  created_at: "2026-06-01T10:00:00Z",
  updated_at: "2026-06-01T10:00:00Z",
  sealed: false,
  ...p,
});

describe("brain map", () => {
  it("strips filler words in English, French and Tunisian", () => {
    expect(words("The boxers of Bab Jdid, et les vieux boxeurs w kif")).toEqual([
      "boxers",
      "bab",
      "jdid",
      "vieux",
      "boxeurs",
    ]);
  });
  it("finds groups from how notes link", () => {
    const e = [
      ["a", "b"],
      ["b", "c"],
      ["a", "c"],
      ["x", "y"],
      ["y", "z"],
      ["x", "z"],
    ].map(([s, t]) => ({ s, t, kind: "link" as const }));
    const c = communities(["a", "b", "c", "x", "y", "z", "lone"], e);
    expect(c.get("a")).toBe(c.get("b"));
    expect(c.get("x")).toBe(c.get("z"));
    expect(c.get("a")).not.toBe(c.get("x"));
    expect(c.get("lone")).toBe(-1);
  });
  it("names a group by the words that set it apart", () => {
    const n = nameGroups(
      new Map([
        [0, ["a", "b"]],
        [1, ["c", "d"]],
      ]),
      new Map([
        ["a", ["boxing", "film", "tunis"]],
        ["b", ["boxing", "film", "old"]],
        ["c", ["money", "film", "rent"]],
        ["d", ["money", "studio", "film"]],
      ]),
    );
    expect(n.get(0)![0]).toBe("boxing");
    expect(n.get(1)![0]).toBe("money");
  });
  it("lays out, makes a timeline, and reads patterns", () => {
    const notes = [
      note("a", "Boxing film in Bab Jdid"),
      note("b", "Boxing gym portraits"),
      note("c", "Studio rent money"),
      note("d", "Studio day rate money"),
      note("e", "Lonely thought", { kind: "thought" }),
      note("f", "Decide on the camera", { kind: "decision" }),
    ];
    const g = build(
      notes,
      [
        { a: "a", b: "b" },
        { a: "c", b: "d" },
        { a: "b", b: "c" },
      ],
      [],
      false,
    );
    const pos = layout(g.nodes, g.edges);
    expect(pos.size).toBe(6);
    expect(Number.isFinite(pos.get("a")!.x)).toBe(true);
    const t = timeline(g.nodes);
    expect(t.pos.size).toBe(6);
    const ins = insights(notes, g.nodes, g.edges, pos, Date.parse("2026-12-09"));
    expect(ins.loose.map((n) => n.id)).toEqual(expect.arrayContaining(["e", "f"]));
    expect(ins.openDecisions.map((n) => n.id)).toEqual(["f"]);
    expect(ins.dormant.length).toBeGreaterThan(0);
    expect(ins.themes.length).toBeGreaterThanOrEqual(1);
  });
});

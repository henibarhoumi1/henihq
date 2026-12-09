import { describe, expect, it } from "vitest";
import { crewCost, progress, startingChecklist } from "./production";

describe("productions", () => {
  it("starts each kind with its own checklist", () => {
    expect(startingChecklist("reel").length).toBeLessThan(startingChecklist("campaign").length);
    expect(startingChecklist("photoshoot").some((x) => x.text === "Retouching")).toBe(true);
    expect(new Set(startingChecklist("film").map((x) => x.phase))).toEqual(new Set(["pre", "prod", "post"]));
  });
  it("adds up crew and progress", () => {
    expect(
      crewCost([
        { contact_id: null, name: "DOP", role: "DOP", rate: 600, days: 2, phone: "" },
        { contact_id: null, name: "MUA", role: "", rate: 250.5, days: 1, phone: "" },
      ]),
    ).toBe(1450.5);
    expect(
      progress(
        [
          { phase: "pre", text: "a", done: true },
          { phase: "pre", text: "b", done: false },
          { phase: "post", text: "c", done: true },
        ],
        "pre",
      ),
    ).toEqual({ done: 1, total: 2 });
  });
});

import { describe, expect, it } from "vitest";
import { block, numberOf, plain, shortcut } from "./blocks";

describe("page blocks", () => {
  it("turns typed shortcuts into block types", () => {
    expect(shortcut("## ")).toEqual({ type: "h2", text: "" });
    expect(shortcut("- ")).toEqual({ type: "bullet", text: "" });
    expect(shortcut("[] ")).toEqual({ type: "todo", text: "" });
    expect(shortcut("---")).toEqual({ type: "divider", text: "" });
    expect(shortcut("#hashtag")).toBeNull();
  });
  it("numbers each run of a numbered list from 1", () => {
    const b = [block("number"), block("number"), block("text"), block("number")];
    expect([0, 1, 3].map((i) => numberOf(b, i))).toEqual([1, 2, 1]);
  });
  it("reads a page as plain text", () => {
    expect(plain([block("h1", "Title"), block("divider"), block("text", "Body")])).toBe("Title\nBody");
  });
});

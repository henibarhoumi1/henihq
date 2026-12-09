import { describe, expect, it } from "vitest";
import { addDays, parseQuick } from "./parse";

const now = new Date(2026, 11, 9, 18, 30); // Wednesday 9 Dec 2026

describe("quick add", () => {
  it("reads days and times in English", () => {
    expect(parseQuick("call Sami tomorrow 3pm", now)).toEqual({
      title: "Call Sami",
      day: "2026-12-10",
      at: "15:00",
      kind: "task",
      star: false,
    });
    expect(parseQuick("Meeting Atlas friday at 10:30", now)).toMatchObject({
      title: "Meeting Atlas",
      day: "2026-12-11",
      at: "10:30",
      kind: "event",
    });
    expect(parseQuick("gym 7am", now)).toMatchObject({ title: "Gym", day: "2026-12-09", at: "07:00" });
  });
  it("reads French", () => {
    expect(parseQuick("rdv dentiste lundi 9h", now)).toMatchObject({
      title: "Rdv dentiste",
      day: "2026-12-14",
      at: "09:00",
      kind: "event",
    });
    expect(parseQuick("payer loyer demain 14h30 !", now)).toMatchObject({
      title: "Payer loyer",
      day: "2026-12-10",
      at: "14:30",
      star: true,
    });
  });
  it("dates and plain tasks", () => {
    expect(parseQuick("invoice Lumen 15/12", now)).toMatchObject({
      title: "Invoice Lumen",
      day: "2026-12-15",
      at: null,
    });
    expect(parseQuick("renew passport 3/1", now)).toMatchObject({ day: "2027-01-03" });
    expect(parseQuick("buy lens", now)).toEqual({ title: "Buy lens", day: null, at: null, kind: "task", star: false });
    expect(parseQuick("wednesday review", now).day).toBe("2026-12-16"); // same weekday means next week
  });
  it("adds days across months", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });
});

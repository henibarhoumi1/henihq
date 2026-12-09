import { describe, expect, it } from "vitest";
import { bestOf, e1rm, nextWorkout, records, suggest, volume, type LoggedSet } from "./model";

const set = (p: Partial<LoggedSet>): LoggedSet => ({
  id: "x",
  session_id: "s",
  ex: "Squat",
  item_no: 0,
  set_no: 1,
  weight: 0,
  reps: 0,
  kind: "work",
  done_at: "",
  ...p,
});

describe("training", () => {
  it("estimates a max", () => {
    expect(e1rm(100, 1)).toBe(100);
    expect(e1rm(80, 8)).toBe(101.3);
    expect(e1rm(80, 0)).toBe(0);
  });
  it("ignores warm-ups for bests and volume", () => {
    const s = [
      set({ weight: 120, reps: 5, kind: "warmup" }),
      set({ weight: 80, reps: 8 }),
      set({ weight: 85, reps: 5 }),
    ];
    expect(bestOf(s)).toEqual({ weight: 80, reps: 8, e: 101.3 });
    expect(volume(s)).toBe(1065);
  });
  it("flags a record only when it beats history", () => {
    const s = [set({ weight: 85, reps: 8 }), set({ weight: 90, reps: 8 })];
    expect(records(s, { Squat: 100 })).toEqual([{ ex: "Squat", weight: 90, reps: 8, e: 114 }]);
    expect(records(s, {})).toEqual([]);
  });
  it("steps up only after every target was hit", () => {
    const hit = [set({ set_no: 1, weight: 60, reps: 8 }), set({ set_no: 2, weight: 60, reps: 8 })];
    const miss = [set({ set_no: 1, weight: 60, reps: 8 }), set({ set_no: 2, weight: 60, reps: 6 })];
    expect(suggest({ reps: 8, weight: 55 }, hit, 2)).toEqual({ reps: 8, weight: 62.5 });
    expect(suggest({ reps: 8, weight: 55 }, miss, 2)).toEqual({ reps: 8, weight: 60 });
    expect(suggest({ reps: 8, weight: 55 }, [], 1)).toEqual({ reps: 8, weight: 55 });
    expect(suggest({ reps: 15, weight: 8 }, [set({ weight: 8, reps: 15 })], 1)).toEqual({ reps: 15, weight: 9 });
  });
  it("rotates days", () => {
    const w = [
      { id: "a", position: 0 },
      { id: "b", position: 1 },
      { id: "c", position: 2 },
    ];
    expect(nextWorkout(w, null)?.id).toBe("a");
    expect(nextWorkout(w, "a")?.id).toBe("b");
    expect(nextWorkout(w, "c")?.id).toBe("a");
  });
});

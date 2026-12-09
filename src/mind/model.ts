// Mind: note kinds, and the weekly patterns, written as plain sentences, never a score.

export type Kind = "idea" | "thought" | "decision" | "dream" | "goal" | "journal";
export const KINDS: { id: Kind; name: string; one: string }[] = [
  { id: "idea", name: "Ideas", one: "Idea" },
  { id: "thought", name: "Thoughts", one: "Thought" },
  { id: "decision", name: "Decisions", one: "Decision" },
  { id: "goal", name: "Goals", one: "Goal" },
  { id: "dream", name: "Dreams", one: "Dream" },
  { id: "journal", name: "Journal", one: "Journal" },
];

export interface Note {
  id: string;
  kind: Kind;
  title: string;
  body: string;
  tags: string[];
  people: string[];
  pinned: boolean;
  status: string;
  review_on: string | null;
  outcome: string;
  grade: number | null;
  created_at: string;
  updated_at: string;
  sealed: boolean;
}
export interface Link {
  a: string;
  b: string;
  state: "linked" | "dismissed";
}
export interface Checkin {
  day: string;
  mood: number | null;
  energy: number | null;
  anxiety: number | null;
  sleep: number | null;
  habits: Record<string, number>;
  note: string;
  sealed?: string;
}

export const label = (n: Pick<Note, "title" | "body"> & { sealed?: boolean }) =>
  n.title.trim() || (n.sealed ? "Sealed note" : n.body.trim().split("\n")[0].slice(0, 60)) || "Untitled";

/** #tags written in the text. */
export function tagsIn(text: string): string[] {
  return [...new Set((text.match(/#[\p{L}\p{N}_-]+/gu) ?? []).map((t) => t.slice(1).toLowerCase()))].slice(0, 20);
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Compare mood on days with and without something, over the check-ins given. A sentence only when both
 * sides have at least 4 days and the gap is at least half a point, so noise stays quiet.
 */
export function patterns(
  checkins: Checkin[],
  trainedDays: Set<string>,
  spendByDay: Record<string, number>,
  habitNames: Record<string, string>,
): string[] {
  const out: string[] = [];
  const withMood = checkins.filter((c) => c.mood != null);
  const compare = (yes: Checkin[], no: Checkin[], yesText: string, noText: string) => {
    if (yes.length < 4 || no.length < 4) return;
    const a = avg(yes.map((c) => c.mood!)),
      b = avg(no.map((c) => c.mood!));
    if (Math.abs(a - b) >= 0.5)
      out.push(`On days ${yesText} your mood averaged ${r1(a)}, against ${r1(b)} on days ${noText}.`);
  };
  compare(
    withMood.filter((c) => c.sleep != null && c.sleep < 6),
    withMood.filter((c) => c.sleep != null && c.sleep >= 7),
    "after under 6 hours of sleep",
    "after 7 or more",
  );
  compare(
    withMood.filter((c) => trainedDays.has(c.day)),
    withMood.filter((c) => !trainedDays.has(c.day)),
    "you trained",
    "you didn't",
  );
  for (const [k, name] of Object.entries(habitNames)) {
    const prevDay = (d: string) => {
      const x = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) - 1));
      return x.toISOString().slice(0, 10);
    };
    const byDay = Object.fromEntries(checkins.map((c) => [c.day, c.habits?.[k] ?? 0]));
    compare(
      withMood.filter((c) => (byDay[prevDay(c.day)] ?? 0) > 0),
      withMood.filter((c) => byDay[prevDay(c.day)] === 0),
      `after a day with ${name}`,
      "after a day without",
    );
  }
  const low = withMood.filter((c) => c.mood! <= 2).map((c) => spendByDay[c.day] ?? 0);
  const good = withMood.filter((c) => c.mood! >= 4).map((c) => spendByDay[c.day] ?? 0);
  if (low.length >= 4 && good.length >= 4) {
    const a = avg(low),
      b = avg(good);
    if (a > b * 1.4 && a - b > 20)
      out.push(`You spend more on low days: about ${Math.round(a)} TND, against ${Math.round(b)} on good ones.`);
  }
  return out;
}

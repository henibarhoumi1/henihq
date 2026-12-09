// Quick add for the to-do list: "call Sami tomorrow 15h", "meeting Atlas friday at 10:30", "gym 7am",
// "rdv dentiste lundi 9h". English and French. Pure and tested.

export interface Parsed {
  title: string;
  day: string | null;
  at: string | null;
  kind: "task" | "event";
  star: boolean;
}

const DAYS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  dimanche: 0,
  monday: 1,
  mon: 1,
  lundi: 1,
  tuesday: 2,
  tue: 2,
  mardi: 2,
  wednesday: 3,
  wed: 3,
  mercredi: 3,
  thursday: 4,
  thu: 4,
  jeudi: 4,
  friday: 5,
  fri: 5,
  vendredi: 5,
  saturday: 6,
  sat: 6,
  samedi: 6,
};

export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return isoDay(new Date(y, m - 1, d + n));
};

export function parseQuick(input: string, now = new Date()): Parsed {
  let s = " " + input.trim() + " ";
  const today = isoDay(now);
  let day: string | null = null,
    at: string | null = null,
    kind: Parsed["kind"] = "task",
    star = false;
  const take = (re: RegExp, f: (m: RegExpMatchArray) => void) => {
    const m = s.match(re);
    if (m) {
      f(m);
      s = s.replace(m[0], " ");
    }
  };

  take(/\s!+(?=\s)/, () => {
    star = true;
  });
  // Time: 15h, 15h30, 15:30, 3pm, 3:30pm, at 9, à 9h
  take(/\s(?:at|à|a)?\s*(\d{1,2})(?:[:h.](\d{2}))?\s*(am|pm)\b/i, (m) => {
    let h = Number(m[1]) % 12;
    if (m[3].toLowerCase() === "pm") h += 12;
    at = `${String(h).padStart(2, "0")}:${m[2] ?? "00"}`;
  });
  if (!at)
    take(/\s(?:at|à|a)?\s*(\d{1,2})[:h](\d{2})?(?=\s)/i, (m) => {
      const h = Number(m[1]);
      if (h < 24) at = `${String(h).padStart(2, "0")}:${m[2] ?? "00"}`;
    });
  if (!at)
    take(/\s(?:at|à)\s+(\d{1,2})(?=\s)/i, (m) => {
      const h = Number(m[1]);
      if (h < 24) at = `${String(h).padStart(2, "0")}:00`;
    });
  // Day words.
  take(/\s(today|tonight|aujourd'hui|auj|ce soir)(?=\s)/i, () => {
    day = today;
  });
  take(/\s(tomorrow|tmrw|demain)(?=\s)/i, () => {
    day = addDays(today, 1);
  });
  take(/\s(day after tomorrow|après-demain|apres-demain)(?=\s)/i, () => {
    day = addDays(today, 2);
  });
  take(/\s(next week|semaine prochaine)(?=\s)/i, () => {
    day = addDays(today, 7);
  });
  take(
    /\s(?:on\s+|next\s+|ce\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|wed|thu|fri|sat|dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi)(?:\s+prochain)?(?=\s)/i,
    (m) => {
      const want = DAYS[m[1].toLowerCase()];
      let n = (want - now.getDay() + 7) % 7;
      if (n === 0) n = 7;
      day = addDays(today, n);
    },
  );
  // 12/12, 12-12, 12/12/2027
  take(/\s(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?(?=\s)/, (m) => {
    const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : now.getFullYear();
    let d = isoDay(new Date(y, Number(m[2]) - 1, Number(m[1])));
    if (!m[3] && d < today) d = isoDay(new Date(y + 1, Number(m[2]) - 1, Number(m[1])));
    day = d;
  });
  if (
    /\b(meeting|meet|call with|rdv|rendez-vous|réunion|reunion|appointment|shoot|interview|dinner with|lunch with)\b/i.test(
      s,
    )
  )
    kind = "event";
  if (at && !day) day = today;
  const title = s.replace(/\s+/g, " ").trim();
  return { title: title ? title[0].toUpperCase() + title.slice(1) : input.trim(), day, at, kind, star };
}

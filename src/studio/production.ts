// Productions: phases, the checklist each kind of job starts with, and what the crew costs.

export type Phase = "idea" | "pre" | "prod" | "post" | "delivered";
export type PKind = "reel" | "video" | "photoshoot" | "campaign" | "film";
export const PHASES: { id: Phase; name: string }[] = [
  { id: "idea", name: "Idea" },
  { id: "pre", name: "Pre-production" },
  { id: "prod", name: "Production" },
  { id: "post", name: "Post-production" },
  { id: "delivered", name: "Delivered" },
];
export const PKINDS: { id: PKind; name: string }[] = [
  { id: "reel", name: "Reel" },
  { id: "video", name: "Video" },
  { id: "photoshoot", name: "Photoshoot" },
  { id: "campaign", name: "Campaign" },
  { id: "film", name: "Film" },
];

export interface Check {
  phase: "pre" | "prod" | "post";
  text: string;
  done: boolean;
}
export interface Crew {
  contact_id: string | null;
  name: string;
  role: string;
  rate: number;
  days: number;
  phone: string;
}
export interface Item {
  text: string;
  done: boolean;
}
export interface Slot {
  time: string;
  text: string;
}
export interface Production {
  id: string;
  title: string;
  kind: PKind;
  phase: Phase;
  contact_id: string | null;
  hat: string;
  shoot_on: string | null;
  shoot_end: string | null;
  deliver_on: string | null;
  location: string;
  call_time: string;
  fee: number | null;
  budget: number | null;
  currency: string;
  brief: string;
  checklist: Check[];
  shots: Item[];
  crew: Crew[];
  gear: Item[];
  schedule: Slot[];
  page_id: string | null;
  board_id: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

const c = (phase: Check["phase"], items: string[]): Check[] => items.map((text) => ({ phase, text, done: false }));

export function startingChecklist(kind: PKind): Check[] {
  const pre = [
    "Brief agreed",
    "Quote signed and deposit in",
    "Concept / treatment",
    "Moodboard",
    "Script or shot list",
    "Locations confirmed",
    "Casting / talent confirmed",
    "Crew booked",
    "Gear list and rentals",
    "Call sheet sent",
  ];
  const prod = [
    "Gear checked and batteries charged",
    "Cards formatted",
    "Releases signed",
    "Behind-the-scenes captured",
    "Footage backed up twice",
  ];
  const post = [
    "Selects",
    "Rough cut",
    "Client notes",
    "Colour",
    "Sound / music licensed",
    "Final export",
    "Delivered",
    "Balance invoiced",
  ];
  if (kind === "photoshoot")
    return [
      ...c("pre", pre.filter((x) => x !== "Script or shot list").concat("Shot list")),
      ...c("prod", prod),
      ...c("post", ["Selects", "Retouching", "Client picks", "Final files delivered", "Balance invoiced"]),
    ];
  if (kind === "reel")
    return [
      ...c("pre", ["Idea and hook", "Shot list", "Location", "Talent"]),
      ...c("prod", ["Shoot", "Footage backed up"]),
      ...c("post", ["Edit", "Captions", "Music", "Posted", "Invoiced"]),
    ];
  return [...c("pre", pre), ...c("prod", prod), ...c("post", post)];
}

export function crewCost(crew: Crew[]): number {
  return Math.round(crew.reduce((t, m) => t + (Number(m.rate) || 0) * (Number(m.days) || 0), 0) * 1000) / 1000;
}

export function progress(list: Check[], phase?: Check["phase"]): { done: number; total: number } {
  const l = phase ? list.filter((x) => x.phase === phase) : list;
  return { done: l.filter((x) => x.done).length, total: l.length };
}

// Work: lead stages, who's due a message, and filling message templates.

export type Stage = "new" | "contacted" | "talking" | "proposal" | "won" | "lost";
export const STAGES: { id: Stage; name: string }[] = [
  { id: "new", name: "New" },
  { id: "contacted", name: "Contacted" },
  { id: "talking", name: "Talking" },
  { id: "proposal", name: "Proposal" },
  { id: "won", name: "Won" },
  { id: "lost", name: "Lost" },
];
export const SOURCES = ["instagram", "referral", "website", "whatsapp", "email", "event", "other"] as const;

export interface LogItem {
  at: string;
  kind: string;
  text: string;
}
export interface Lead {
  id: string;
  name: string;
  company: string;
  contact_id: string | null;
  email: string;
  phone: string;
  instagram: string;
  source: (typeof SOURCES)[number];
  stage: Stage;
  kind: string;
  value: number | null;
  currency: string;
  hat: string;
  next_on: string | null;
  next_action: string;
  notes: string;
  lost_reason: string;
  log: LogItem[];
  won_on: string | null;
  created_at: string;
  updated_at: string;
}

export const isOpen = (l: Pick<Lead, "stage">) => l.stage !== "won" && l.stage !== "lost";

/** Open leads whose next step is today or earlier, oldest first. New leads with no date count as due. */
export function dueLeads(leads: Lead[], today: string): Lead[] {
  return leads
    .filter((l) => isOpen(l) && (l.next_on ? l.next_on <= today : l.stage === "new"))
    .sort((a, b) => ((a.next_on ?? "") < (b.next_on ?? "") ? -1 : 1));
}

/** Contacts you said you'd keep in touch with, past their rhythm. */
export function dueContacts<T extends { keep_in_touch_days: number | null; last_contact_on: string | null }>(
  contacts: T[],
  today: string,
): (T & { daysOver: number })[] {
  const t = Date.parse(today);
  return contacts
    .flatMap((c) => {
      if (!c.keep_in_touch_days) return [];
      const since = c.last_contact_on ? Math.floor((t - Date.parse(c.last_contact_on)) / 864e5) : Infinity;
      const over = since - c.keep_in_touch_days;
      return over >= 0 ? [{ ...c, daysOver: Number.isFinite(over) ? over : 999 }] : [];
    })
    .sort((a, b) => b.daysOver - a.daysOver);
}

export function fill(body: string, v: { name: string; company: string; date?: string }): string {
  const first = v.name.trim().split(/\s+/)[0] ?? "";
  return body
    .replace(/\{first\}/g, first)
    .replace(/\{name\}/g, v.name)
    .replace(/\{company\}/g, v.company || "your brand")
    .replace(/\{date\}/g, v.date ?? "Friday");
}

/** A phone number as wa.me wants it: digits only, Tunisian numbers get 216. */
export function waNumber(phone: string): string {
  const d = phone.replace(/\D/g, "");
  if (!d) return "";
  if (d.length === 8) return "216" + d;
  return d.replace(/^00/, "");
}

export function addDays(day: string, n: number): string {
  const d = new Date(day + "T00:00:00");
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// The pastel set from office.css (--p1 … --p6), for the places CSS can't reach: the Brain canvas and
// colours that need see-through steps. Chart series and identity (accounts, apps, kinds of note) only;
// never used to mean good or bad. Keep in step with :root.
export const PASTEL = ["#cbbef6", "#b9f2cf", "#ffd6b8", "#bcd9ff", "#ffc8dc", "#eef0ff"] as const;
/** The four used for identity tiles (accounts, apps, people). */
export const IDENTITY = PASTEL.slice(0, 4);
export const INK_ON_PASTEL = "#0b0a10";
export const BG = "#07060a";

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
/** The same pastel for the same name, every time. */
export const pastelFor = (name: string) => IDENTITY[hash(name || "·") % IDENTITY.length];

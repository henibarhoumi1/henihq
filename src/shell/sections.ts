// HQ's sections. Eleven at most in the menu; pages that belong together are tabs inside one section,
// so the menu fits a MacBook screen and the phone shows one simple row of tabs per section.

export interface Tab {
  to: string;
  name: string;
}
export interface Section {
  key: string;
  to: string;
  name: string;
  icon: string;
  group: string;
  tabs: Tab[];
  /** Only shown when switched on in Settings → Sections. The pages and their data stay either way. */
  optional?: "work";
}

export const SECTIONS: Section[] = [
  { key: "today", to: "/", name: "Today", icon: "today", group: "", tabs: [] },
  {
    key: "todo",
    to: "/todo",
    name: "To-do",
    icon: "check",
    group: "",
    tabs: [],
  },
  {
    key: "food",
    to: "/nutrition",
    name: "Food",
    icon: "food",
    group: "Body",
    tabs: [
      { to: "/nutrition", name: "Today" },
      { to: "/nutrition/recipes", name: "Recipes" },
    ],
  },
  { key: "gym", to: "/training", name: "Gym", icon: "training", group: "Body", tabs: [] },
  {
    key: "money",
    to: "/money",
    name: "Money",
    icon: "money",
    group: "Money",
    tabs: [
      { to: "/money", name: "Overview" },
      { to: "/money/entries", name: "Entries" },
      { to: "/money/plan", name: "Plan" },
      { to: "/money/stats", name: "Statistics" },
      { to: "/money/goals", name: "Goals" },
      { to: "/wishlist", name: "Wishlist" },
    ],
  },
  {
    key: "brain",
    to: "/brain",
    name: "Brain",
    icon: "brain",
    group: "Mind",
    tabs: [
      { to: "/brain", name: "Map" },
      { to: "/journal", name: "Journal" },
      { to: "/ventures", name: "Business ideas" },
    ],
  },
  {
    key: "studio",
    to: "/whiteboards",
    name: "Studio",
    icon: "board",
    group: "Mind",
    tabs: [
      { to: "/whiteboards", name: "Whiteboards" },
      { to: "/pages", name: "Pages" },
      { to: "/gallery", name: "Gallery" },
      { to: "/library", name: "Library" },
      { to: "/lists", name: "Films & music" },
    ],
  },
  {
    key: "work",
    to: "/leads",
    name: "Work",
    icon: "leads",
    group: "Mind",
    optional: "work",
    tabs: [
      { to: "/leads", name: "Leads" },
      { to: "/productions", name: "Productions" },
      { to: "/invoices", name: "Invoices" },
      { to: "/contacts", name: "Contacts" },
    ],
  },
  { key: "tools", to: "/tools", name: "Tools", icon: "tools", group: "More", tabs: [] },
  { key: "vault", to: "/vault", name: "Vault", icon: "vault", group: "More", tabs: [] },
  { key: "settings", to: "/settings", name: "Settings", icon: "settings", group: "More", tabs: [] },
];

const under = (path: string, to: string) => (to === "/" ? path === "/" : path === to || path.startsWith(to + "/"));

/** The section a page belongs to: the longest matching tab or section path wins. */
export function sectionFor(path: string): { section: Section; tab: Tab | null } | null {
  let best: { section: Section; tab: Tab | null; len: number } | null = null;
  for (const s of SECTIONS) {
    for (const t of s.tabs.length ? s.tabs : [{ to: s.to, name: s.name }]) {
      if (under(path, t.to) && (!best || t.to.length > best.len))
        best = { section: s, tab: s.tabs.length ? t : null, len: t.to.length };
    }
  }
  return best && { section: best.section, tab: best.tab };
}

/** The sections in the menu, given which optional ones are switched on. */
export const visibleSections = (opts: { work: boolean }) => SECTIONS.filter((s) => !s.optional || opts[s.optional]);

// The business machine: the questions that turn an idea into a business, and the numbers behind it.

export interface Cost {
  id: string;
  name: string;
  kind: "startup" | "monthly";
  amount: number;
}
export interface Step {
  id: string;
  text: string;
  done: boolean;
  due: string | null;
}
export interface Material {
  id: string;
  name: string;
  qty: number;
  cost: number;
}
export interface Model {
  unit?: string;
  price?: number;
  unitsLow?: number;
  unitsMid?: number;
  unitsHigh?: number;
  varCost?: number | null;
  feesPct?: number;
  taxPct?: number;
  growthPct?: number;
  materials?: Material[];
  laborMin?: number;
  hourly?: number;
  batch?: number;
  capacity?: number;
  checks?: Record<string, boolean>;
}
export interface Venture {
  id: string;
  name: string;
  pitch: string;
  stage: Stage;
  answers: Record<string, string>;
  costs: Cost[];
  model: Model;
  steps: Step[];
  icon: string;
  created_at: string;
  updated_at: string;
}
export type Stage = "idea" | "validating" | "planning" | "launching" | "running" | "parked" | "dropped";
export const STAGES: { id: Stage; name: string }[] = [
  { id: "idea", name: "Idea" },
  { id: "validating", name: "Testing" },
  { id: "planning", name: "Planning" },
  { id: "launching", name: "Launching" },
  { id: "running", name: "Running" },
  { id: "parked", name: "Parked" },
  { id: "dropped", name: "Dropped" },
];

export interface Q {
  id: string;
  q: string;
  hint: string;
  key?: boolean;
}
export interface Section {
  id: string;
  name: string;
  icon: string;
  intro: string;
  qs: Q[];
}

/** The questions, in the order a sharp partner would ask them. key = needed before spending money. */
export const SECTIONS: Section[] = [
  {
    id: "idea",
    name: "The idea",
    icon: "bulb",
    intro: "Say it plainly. If it doesn't fit in two sentences, it isn't clear yet.",
    qs: [
      {
        id: "problem",
        q: "What problem does it solve, for whom?",
        hint: 'Name the pain, not the product. "Small brands in Tunis can\'t get a professional product video under 1,500 TND."',
        key: true,
      },
      {
        id: "solution",
        q: "What exactly do you sell?",
        hint: "The thing someone pays for: a product, a package, a subscription.",
        key: true,
      },
      {
        id: "why_you",
        q: "Why are you the one to do it?",
        hint: "Skills, network, gear, audience, access others don't have.",
      },
      { id: "why_now", q: "Why now?", hint: "What changed: a trend, a tool, a law, a gap that opened." },
    ],
  },
  {
    id: "customers",
    name: "Customers",
    icon: "contacts",
    intro: 'One clear first customer beats "everyone".',
    qs: [
      {
        id: "who",
        q: "Who is the first customer, exactly?",
        hint: "Age, job, city, budget, where they spend time. A real person you could call.",
        key: true,
      },
      {
        id: "size",
        q: "How many of them are there, and how many could you reach in a year?",
        hint: 'Rough is fine: "~2,000 cafés in Grand Tunis, I can reach 300."',
      },
      {
        id: "today",
        q: "What do they use or pay for today instead?",
        hint: "Your real competitor is often doing nothing, or a cousin with a phone.",
      },
      {
        id: "reach",
        q: "How will you reach them?",
        hint: "Instagram, referrals, walking in, partners, ads. Which costs least per customer?",
        key: true,
      },
    ],
  },
  {
    id: "offer",
    name: "Offer & price",
    icon: "money",
    intro: "Price from the value to them, check it against your costs.",
    qs: [
      {
        id: "packages",
        q: "What are the offers or products, and their prices?",
        hint: "Basic / standard / premium works for services. Keep it to three.",
        key: true,
      },
      {
        id: "positioning",
        q: "Why pick you over the alternatives?",
        hint: "Faster, better looking, cheaper, local, trusted. Pick one you can prove.",
      },
      {
        id: "competitors",
        q: "Who else does this, and what do they charge?",
        hint: "List 3 with their prices. If nobody does it, ask why.",
      },
    ],
  },
  {
    id: "validate",
    name: "Test it first",
    icon: "target",
    intro: "Prove people pay before you spend. Two weeks, small money.",
    qs: [
      {
        id: "test",
        q: "What's the cheapest test that proves people will pay?",
        hint: "Pre-sell 5, a landing page with a price, a DM campaign, one pop-up day.",
        key: true,
      },
      {
        id: "signal",
        q: "What result means go, and what means stop?",
        hint: '"10 paid pre-orders in 14 days = go. Under 3 = rethink."',
      },
      { id: "results", q: "What happened when you tested?", hint: "Numbers and what people said." },
    ],
  },
  {
    id: "ops",
    name: "Operations",
    icon: "settings",
    intro: "How it actually runs on a normal Tuesday.",
    qs: [
      {
        id: "delivery",
        q: "How is it made and delivered, step by step?",
        hint: "From order to customer happy. Every step is a cost and a place it can break.",
        key: true,
      },
      {
        id: "suppliers",
        q: "Suppliers, equipment, place?",
        hint: "Who you depend on, what you need to buy or rent, where it happens.",
      },
      {
        id: "team",
        q: "Who does what? What do you do yourself, what do you pay for?",
        hint: "Roles, freelancers, when you'd hire. Your hours a week.",
      },
      { id: "tools", q: "Which tools and systems run it?", hint: "Payments, booking, invoicing, stock, social, CRM." },
    ],
  },
  {
    id: "launch",
    name: "Brand & launch",
    icon: "spark",
    intro: "The first 10 customers, by name if you can.",
    qs: [
      {
        id: "name",
        q: "Name, look, and the one sentence on the Instagram bio?",
        hint: "Check the name is free (INNORPI, Instagram handle, domain).",
      },
      {
        id: "first10",
        q: "How do you get the first 10 customers?",
        hint: "Exact plan: who, which message, which offer.",
        key: true,
      },
      {
        id: "channels",
        q: "After that: which channels, how much a month?",
        hint: "Content, ads, partnerships, referrals.",
      },
    ],
  },
  {
    id: "risks",
    name: "Risks",
    icon: "shield",
    intro: "What kills it, and what you do if it happens.",
    qs: [
      {
        id: "kill",
        q: "What are the three things most likely to kill it?",
        hint: "No demand, cash runs out, a supplier, a partner, a law, your time.",
        key: true,
      },
      { id: "plan_b", q: "For each: how do you spot it early and what do you do?", hint: "" },
      {
        id: "limit",
        q: "How much money and time will you risk before stopping?",
        hint: 'Decide now, while you\'re calm. "3,000 TND and 3 months."',
        key: true,
      },
    ],
  },
];

/** Starting a business in Tunisia: the paperwork to tick off. Facts change: confirm with an accountant. */
export const LEGAL: { id: string; name: string; hint: string }[] = [
  {
    id: "form",
    name: "Choose the legal form",
    hint: "Auto-entrepreneur (small turnover, simple), personne physique, SUARL (one owner, limited liability), SARL (partners).",
  },
  {
    id: "rne",
    name: "Register with the RNE",
    hint: "Registre National des Entreprises: gives the company its official existence.",
  },
  { id: "tax", name: "Get the tax ID (matricule fiscal)", hint: "At the tax office; decides your tax and VAT regime." },
  {
    id: "vat",
    name: "Know your VAT and invoicing rules",
    hint: "Whether you charge VAT, what your invoices must show, withholding with clients.",
  },
  { id: "cnss", name: "Register with the CNSS", hint: "Social security for you, and for anyone you employ." },
  {
    id: "bank",
    name: "Open a business bank account",
    hint: "Keeps the money separate from yours; needed for most forms.",
  },
  {
    id: "licence",
    name: "Licences or permits for this activity",
    hint: "Food, health, import, events, location rules: check what applies.",
  },
  {
    id: "brand",
    name: "Protect the name (INNORPI)",
    hint: "Trademark the name and logo before you spend on branding.",
  },
  {
    id: "contracts",
    name: "Contracts and terms",
    hint: "Client contract, terms of sale, partner agreement (who owns what, who decides, how you split).",
  },
  { id: "insurance", name: "Insurance", hint: "Gear, liability, premises." },
  { id: "accountant", name: "An accountant", hint: "Declarations, payroll, year-end. Usually worth it from day one." },
];

const n = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);

/** Cost of one unit from the production numbers: materials, labour time, anything per batch spread out. */
export function unitCost(m: Model): { materials: number; labor: number; total: number } {
  const batch = Math.max(1, n(m.batch) || 1);
  const materials = (m.materials ?? []).reduce((t, x) => t + n(x.qty) * n(x.cost), 0) / batch;
  const labor = (n(m.laborMin) / 60) * n(m.hourly);
  return { materials: round(materials), labor: round(labor), total: round(materials + labor) };
}

export interface Scenario {
  name: string;
  units: number;
  revenue: number;
  variable: number;
  fixed: number;
  fees: number;
  profitBeforeTax: number;
  tax: number;
  profit: number;
}

/** A month at a given number of units sold. Fees are a share of revenue; tax only on profit. */
export function month(m: Model, monthlyFixed: number, units: number, name = ""): Scenario {
  const price = n(m.price);
  const vc =
    m.varCost != null && m.varCost !== undefined && String(m.varCost) !== "" ? n(m.varCost) : unitCost(m).total;
  const revenue = price * units;
  const variable = vc * units;
  const fees = (revenue * n(m.feesPct)) / 100;
  const before = revenue - variable - fees - monthlyFixed;
  const tax = before > 0 ? (before * n(m.taxPct)) / 100 : 0;
  return {
    name,
    units,
    revenue: round(revenue),
    variable: round(variable),
    fixed: round(monthlyFixed),
    fees: round(fees),
    profitBeforeTax: round(before),
    tax: round(tax),
    profit: round(before - tax),
  };
}

/** Units a month to cover fixed costs, the margin on each unit, payback on the startup money. */
export function economics(v: Pick<Venture, "model" | "costs">) {
  const m = v.model;
  const fixed = v.costs.filter((c) => c.kind === "monthly").reduce((t, c) => t + n(c.amount), 0);
  const startup = v.costs.filter((c) => c.kind === "startup").reduce((t, c) => t + n(c.amount), 0);
  const price = n(m.price);
  const vc = m.varCost != null && String(m.varCost) !== "" ? n(m.varCost) : unitCost(m).total;
  const perUnit = price - vc - (price * n(m.feesPct)) / 100;
  const breakEven = perUnit > 0 ? Math.ceil(fixed / perUnit) : null;
  const scenarios = [
    month(m, fixed, n(m.unitsLow), "Slow"),
    month(m, fixed, n(m.unitsMid), "Expected"),
    month(m, fixed, n(m.unitsHigh), "Strong"),
  ];
  const mid = scenarios[1];
  const payback = startup > 0 && mid.profit > 0 ? Math.ceil(startup / mid.profit) : null;
  const marginPct = price > 0 ? Math.round((perUnit / price) * 100) : null;
  const capacityOk = n(m.capacity) > 0 ? n(m.unitsMid) <= n(m.capacity) : null;
  return {
    fixed: round(fixed),
    startup: round(startup),
    vc: round(vc),
    perUnit: round(perUnit),
    breakEven,
    scenarios,
    payback,
    marginPct,
    capacityOk,
  };
}

/** Twelve months from the expected month, growing by growthPct a month; cash starts at minus the startup costs. */
export function projection(v: Pick<Venture, "model" | "costs">) {
  const e = economics(v);
  let units = n(v.model.unitsMid);
  let cash = -e.startup;
  const out: { m: number; units: number; profit: number; cash: number }[] = [];
  for (let i = 1; i <= 12; i++) {
    const s = month(v.model, e.fixed, Math.round(units));
    cash += s.profit;
    out.push({ m: i, units: Math.round(units), profit: s.profit, cash: round(cash) });
    units *= 1 + n(v.model.growthPct) / 100;
  }
  return out;
}

/** How ready it is to put money in: the key questions, the numbers, the paperwork, a first step. */
export function readiness(v: Venture): { pct: number; gaps: string[] } {
  const gaps: string[] = [];
  let have = 0,
    need = 0;
  for (const s of SECTIONS)
    for (const q of s.qs)
      if (q.key) {
        need++;
        if ((v.answers[q.id] ?? "").trim().length >= 8) have++;
        else gaps.push(q.q);
      }
  need += 3;
  if (n(v.model.price) > 0) have++;
  else gaps.push("Set a price in the numbers.");
  if (v.costs.length) have++;
  else gaps.push("List the startup and monthly costs.");
  if (n(v.model.unitsMid) > 0) have++;
  else gaps.push("Estimate units sold in an expected month.");
  need += 1;
  const checks = Object.values(v.model.checks ?? {}).filter(Boolean).length;
  if (checks >= 3) have++;
  else gaps.push("Work through the legal checklist.");
  need += 1;
  if (v.steps.some((s) => !s.done)) have++;
  else gaps.push("Write the next concrete step.");
  return { pct: Math.round((have / need) * 100), gaps };
}

function round(x: number) {
  return Math.round(x * 100) / 100;
}

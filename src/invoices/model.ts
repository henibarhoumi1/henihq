// Quote and invoice arithmetic, and the words printed on them in English and French.
import { mil } from "@/lib/money";

export interface Line {
  label: string;
  detail?: string;
  qty: number;
  unit: number;
  taxed?: boolean;
}
/** rate: % of taxed lines (VAT). fixed: an amount (timbre fiscal). withhold: % of the total the client keeps back (retenue à la source). */
export interface TaxLine {
  label: string;
  kind: "rate" | "fixed" | "withhold";
  value: number;
  amount?: number;
}
export interface Party {
  name?: string;
  company?: string;
  address?: string;
  tax_id?: string;
  email?: string;
}
export interface Seller {
  legal_name: string;
  trade_line: string;
  address: string;
  tax_id: string;
  email: string;
  phone: string;
  bank_name: string;
  rib: string;
  iban: string;
  bic: string;
  footer: string;
}
export interface Doc {
  kind: "quote" | "invoice";
  number: string;
  status: string;
  client: Party;
  lang: "en" | "fr";
  currency: string;
  title: string;
  issued_on: string;
  due_on: string | null;
  lines: Line[];
  taxes: TaxLine[];
  subtotal: number;
  total: number;
  notes: string;
  paid_on?: string | null;
}

export function totals(lines: Line[], taxes: TaxLine[]) {
  const subtotal = mil(lines.reduce((s, l) => s + Number(l.qty) * Number(l.unit), 0));
  const taxedBase = mil(lines.filter((l) => l.taxed !== false).reduce((s, l) => s + Number(l.qty) * Number(l.unit), 0));
  let gross = subtotal;
  const worked: TaxLine[] = taxes.map((t) => {
    if (t.kind === "rate") {
      const a = mil((taxedBase * Number(t.value)) / 100);
      gross += a;
      return { ...t, amount: a };
    }
    if (t.kind === "fixed") {
      gross += Number(t.value);
      return { ...t, amount: mil(Number(t.value)) };
    }
    return t;
  });
  gross = mil(gross);
  let net = gross;
  const final = worked.map((t) => {
    if (t.kind !== "withhold") return t;
    const a = mil((gross * Number(t.value)) / 100);
    net -= a;
    return { ...t, amount: a };
  });
  return { subtotal, gross, total: mil(net), taxes: final, withholds: final.some((t) => t.kind === "withhold") };
}

/** Sensible tax lines for a new document. */
export function defaultTaxes(
  currency: string,
  vatRegistered: boolean,
  vat: number,
  timbre: number,
  lang: "en" | "fr",
): TaxLine[] {
  const t: TaxLine[] = [];
  if (vatRegistered && currency === "TND")
    t.push({ label: lang === "fr" ? `TVA ${vat}%` : `VAT ${vat}%`, kind: "rate", value: vat });
  if (currency === "TND" && timbre > 0)
    t.push({ label: lang === "fr" ? "Timbre fiscal" : "Stamp duty", kind: "fixed", value: timbre });
  return t;
}

export const WORDS = {
  en: {
    invoice: "Invoice",
    quote: "Quote",
    billed: "Billed to",
    issued: "Issued",
    due: "Due",
    valid: "Valid until",
    item: "Item",
    qty: "Qty",
    unit: "Unit price",
    amount: "Amount",
    subtotal: "Subtotal",
    total: "Total",
    gross: "Total incl. taxes",
    net: "Net to pay",
    pay: "How to pay",
    bank: "Bank",
    notes: "Notes",
    paid: "Paid",
    taxId: "Tax ID",
    thanks: "Thank you.",
  },
  fr: {
    invoice: "Facture",
    quote: "Devis",
    billed: "Facturé à",
    issued: "Date",
    due: "Échéance",
    valid: "Valable jusqu'au",
    item: "Désignation",
    qty: "Qté",
    unit: "Prix unitaire",
    amount: "Montant",
    subtotal: "Total HT",
    total: "Total",
    gross: "Total TTC",
    net: "Net à payer",
    pay: "Règlement",
    bank: "Banque",
    notes: "Notes",
    paid: "Payée",
    taxId: "Matricule fiscal",
    thanks: "Merci.",
  },
};

export function money(n: number, currency: string, lang: "en" | "fr") {
  const digits = currency === "TND" ? 3 : 2;
  const s = new Intl.NumberFormat(lang === "fr" ? "fr-FR" : "en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);
  return `${s} ${currency}`;
}

export function longDate(d: string | null | undefined, lang: "en" | "fr") {
  if (!d) return "";
  return new Date(d + "T00:00:00").toLocaleDateString(lang === "fr" ? "fr-FR" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

import { useQuery } from "@tanstack/react-query";
import { must, supabase } from "@/lib/supabase";
import type { Hat } from "@/lib/money";
import type { Doc, Seller } from "./model";

export interface InvoiceRow extends Doc {
  id: string;
  contact_id: string | null;
  hat: Hat;
  public_token: string;
  from_quote_id: string | null;
  paid_entry_id: string | null;
  created_at: string;
}
export interface InvoiceSettings extends Seller {
  vat_registered: boolean;
  default_vat: number;
  timbre: number;
  prefix: string;
}

export const useInvoices = () =>
  useQuery({
    queryKey: ["invoices"],
    queryFn: async () =>
      (
        must(
          await supabase
            .from("invoices")
            .select("*")
            .order("issued_on", { ascending: false })
            .order("created_at", { ascending: false }),
        ) as InvoiceRow[]
      ).map((r) => ({ ...r, total: Number(r.total), subtotal: Number(r.subtotal) })),
  });

export const useInvoice = (id: string | undefined) =>
  useQuery({
    enabled: !!id && id !== "new",
    queryKey: ["invoice", id],
    queryFn: async () => {
      const r = must(await supabase.from("invoices").select("*").eq("id", id!).single()) as InvoiceRow;
      return { ...r, total: Number(r.total), subtotal: Number(r.subtotal) };
    },
  });

export const useInvoiceSettings = () =>
  useQuery({
    queryKey: ["invoice-settings"],
    queryFn: async () => {
      const s = must(await supabase.from("invoice_settings").select("*").single()) as InvoiceSettings;
      return { ...s, default_vat: Number(s.default_vat), timbre: Number(s.timbre) };
    },
  });

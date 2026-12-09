import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { InvoiceDoc } from "./InvoiceDoc";
import type { Doc, Seller } from "./model";

/** What a client sees from the link: the document, a download button, nothing of HQ. */
export function PublicInvoice() {
  const { token } = useParams();
  const q = useQuery({
    queryKey: ["public-invoice", token],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_public_invoice", { p_token: token });
      if (error) throw error;
      return data as (Doc & { seller: Seller }) | null;
    },
  });
  if (q.isLoading)
    return (
      <div className="auth">
        <p className="label">Opening…</p>
      </div>
    );
  if (!q.data)
    return (
      <div className="auth">
        <div className="box">
          <h1>Not found</h1>
          <p>This link doesn't open a document. Ask Heni for a new one.</p>
        </div>
      </div>
    );
  const d = q.data;
  return (
    <div style={{ background: "transparent", minHeight: "100vh", padding: "32px 16px" }}>
      <div style={{ maxWidth: 860, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
        <div
          className="no-print"
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}
        >
          <span className="label">{d.seller.legal_name}</span>
          <button type="button" className="btn dark" onClick={() => window.print()}>
            {d.lang === "fr" ? "Télécharger en PDF" : "Download PDF"}
          </button>
        </div>
        <InvoiceDoc doc={{ ...d, total: Number(d.total), subtotal: Number(d.subtotal) }} seller={d.seller} />
      </div>
      <style>{`@media print { body, div { background: #fff !important; } div[style*="padding: 32px"] { padding: 0 !important; } }`}</style>
    </div>
  );
}

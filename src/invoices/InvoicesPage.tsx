import { useState } from "react";
import { Link } from "react-router-dom";
import { Field, Sheet } from "@/components/Sheet";
import { fmt, fmtExact, iso } from "@/lib/money";
import { useSave } from "@/lib/api";
import { shortDate } from "@/money/useMoney";
import { useInvoices, useInvoiceSettings, type InvoiceSettings } from "./api";

const STATUS: Record<string, string> = {
  draft: "Draft",
  sent: "Sent",
  accepted: "Accepted",
  paid: "Paid",
  void: "Void",
};

export function InvoicesPage() {
  const list = useInvoices().data ?? [];
  const [show, setShow] = useState<"invoice" | "quote">("invoice");
  const [settings, setSettings] = useState(false);
  const today = iso(new Date());
  const docs = list.filter((d) => d.kind === show);
  const open = list.filter((d) => d.kind === "invoice" && d.status === "sent");
  const late = open.filter((d) => d.due_on && d.due_on < today);
  const year = String(new Date().getFullYear());
  const paidYear = list.filter((d) => d.kind === "invoice" && d.status === "paid" && d.paid_on?.startsWith(year));
  const owed = open.filter((d) => d.currency === "TND").reduce((s, d) => s + d.total, 0);

  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Money</div>
          <h1 className="big">Invoices</h1>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={() => setSettings(true)}>
            Your details
          </button>
          <Link to="/invoices/new?kind=quote" className="btn">
            New quote
          </Link>
          <Link to="/invoices/new" className="btn dark">
            New invoice
          </Link>
        </div>
      </div>
      <section className="stats" style={{ ["--cols" as string]: 3 }}>
        <div>
          <span className="label">Waiting to be paid</span>
          <span className="stat">{open.length}</span>
          <span className="small">{owed ? `${fmt(owed)} TND in dinar invoices` : "—"}</span>
        </div>
        <div>
          <span className="label">Late</span>
          <span className="stat" style={{ color: late.length ? "var(--danger)" : undefined }}>
            {late.length}
          </span>
          <span className="small">{late.length ? "Send a reminder from each one" : "All on time"}</span>
        </div>
        <div>
          <span className="label">Paid in {year}</span>
          <span className="stat">{paidYear.length}</span>
          <span className="small">invoices</span>
        </div>
      </section>
      <div className="seg" role="group" aria-label="Show">
        <button type="button" className={show === "invoice" ? "on" : ""} onClick={() => setShow("invoice")}>
          Invoices
        </button>
        <button type="button" className={show === "quote" ? "on" : ""} onClick={() => setShow("quote")}>
          Quotes
        </button>
      </div>
      <section>
        {docs.length === 0 && <p className="empty">No {show === "invoice" ? "invoices" : "quotes"} yet.</p>}
        {docs.map((d) => {
          const isLate = d.status === "sent" && d.due_on && d.due_on < today;
          return (
            <Link key={d.id} to={`/invoices/${d.id}`} className="row">
              <div className="r-main">
                <div className="r-title">
                  {d.number} · {d.client.company || d.client.name || "No client"}
                </div>
                <div className="r-sub">
                  {d.title || "—"} · {shortDate(d.issued_on)}
                  {d.due_on ? ` · due ${shortDate(d.due_on)}` : ""}
                </div>
              </div>
              <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
                <span
                  className="tag"
                  style={
                    isLate
                      ? { background: "var(--danger-soft)", color: "var(--danger)" }
                      : d.status === "paid"
                        ? {}
                        : { background: "var(--surface-2)", color: "var(--ink)" }
                  }
                >
                  {isLate ? "LATE" : STATUS[d.status].toUpperCase()}
                </span>
                <span className="num" style={{ fontWeight: 700, minWidth: 120, textAlign: "right" }}>
                  {fmtExact(d.total, d.currency)} {d.currency}
                </span>
              </div>
            </Link>
          );
        })}
      </section>
      {settings && <SettingsSheet onClose={() => setSettings(false)} />}
    </>
  );
}

function SettingsSheet({ onClose }: { onClose: () => void }) {
  const s = useInvoiceSettings().data;
  const save = useSave("invoice_settings");
  const [v, setV] = useState<Partial<InvoiceSettings> | null>(null);
  const cur = v ?? s ?? null;
  if (!cur) return null;
  const set = (p: Partial<InvoiceSettings>) => setV({ ...cur, ...p });
  async function submit() {
    const {
      legal_name,
      trade_line,
      address,
      tax_id,
      email,
      phone,
      bank_name,
      rib,
      iban,
      bic,
      footer,
      vat_registered,
      default_vat,
      timbre,
      prefix,
    } = cur as InvoiceSettings;
    // settings has a single row keyed by id = true
    await save.mutateAsync({
      id: true,
      legal_name,
      trade_line,
      address,
      tax_id,
      email,
      phone,
      bank_name,
      rib,
      iban,
      bic,
      footer,
      vat_registered,
      default_vat,
      timbre,
      prefix,
    });
    onClose();
  }
  const t = (k: keyof InvoiceSettings, label: string, area = false) => (
    <Field label={label}>
      {area ? (
        <textarea className="input" value={String(cur[k] ?? "")} onChange={(e) => set({ [k]: e.target.value })} />
      ) : (
        <input className="input" value={String(cur[k] ?? "")} onChange={(e) => set({ [k]: e.target.value })} />
      )}
    </Field>
  );
  return (
    <Sheet
      title="Your details"
      onClose={onClose}
      foot={
        <button type="button" className="btn dark" onClick={submit}>
          Save
        </button>
      }
    >
      {t("legal_name", "Legal name")}
      {t("trade_line", "Under your name")}
      {t("address", "Address", true)}
      <div className="grid2">
        {t("tax_id", "Matricule fiscal")}
        {t("prefix", "Number prefix")}
      </div>
      <div className="grid2">
        {t("email", "Email")}
        {t("phone", "Phone")}
      </div>
      {t("bank_name", "Bank")}
      {t("rib", "RIB (dinars)")}
      <div className="grid2">
        {t("iban", "IBAN (foreign clients)")}
        {t("bic", "BIC / SWIFT")}
      </div>
      <label style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 14 }}>
        <input
          type="checkbox"
          checked={!!cur.vat_registered}
          onChange={(e) => set({ vat_registered: e.target.checked })}
        />{" "}
        I charge VAT
      </label>
      <div className="grid2">
        <Field label="VAT %">
          <input
            className="input num"
            value={cur.default_vat ?? ""}
            onChange={(e) => set({ default_vat: Number(e.target.value) || 0 })}
          />
        </Field>
        <Field label="Timbre fiscal (TND)">
          <input
            className="input num"
            value={cur.timbre ?? ""}
            onChange={(e) => set({ timbre: Number(e.target.value) || 0 })}
          />
        </Field>
      </div>
      {t("footer", "Footer line")}
    </Sheet>
  );
}

import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Confirm, Field, Seg, Sheet } from "@/components/Sheet";
import { useAccounts, useContacts, useSave, useSettings, type Contact } from "@/lib/api";
import { HATS, iso, rateOf, type Hat } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import { useInvoice, useInvoiceSettings, type InvoiceRow } from "./api";
import { InvoiceDoc } from "./InvoiceDoc";
import { defaultTaxes, money, totals, type Doc, type Line, type TaxLine } from "./model";

type Draft = Doc & {
  id?: string;
  contact_id: string | null;
  hat: Hat;
  public_token?: string;
  paid_entry_id?: string | null;
  from_quote_id?: string | null;
};

export function InvoiceEditor() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const existing = useInvoice(id);
  const seller = useInvoiceSettings().data;
  const contacts = useContacts().data ?? [];
  const [d, setD] = useState<Draft | null>(null);
  const [msg, setMsg] = useState("");
  const [paying, setPaying] = useState(false);
  const [newClient, setNewClient] = useState(false);

  useEffect(() => {
    if (d) return;
    if (id === "new" && seller) {
      const kind = params.get("kind") === "quote" ? "quote" : "invoice";
      const due = new Date();
      due.setDate(due.getDate() + (kind === "quote" ? 30 : 15));
      setD({
        kind,
        number: "",
        status: "draft",
        client: {},
        contact_id: null,
        hat: "freelance",
        lang: "en",
        currency: "TND",
        title: "",
        issued_on: iso(new Date()),
        due_on: iso(due),
        lines: [{ label: "", qty: 1, unit: 0, taxed: true }],
        taxes: defaultTaxes("TND", seller.vat_registered, seller.default_vat, seller.timbre, "en"),
        subtotal: 0,
        total: 0,
        notes: "",
      });
    } else if (existing.data) setD(existing.data as Draft);
  }, [id, seller, existing.data, d, params]);

  // Opened from a contact or a won lead: that client, filled in.
  const wanted = params.get("contact");
  useEffect(() => {
    if (d && !d.id && wanted && !d.contact_id) {
      const c = contacts.find((x) => x.id === wanted);
      if (c) pickClient(c);
    }
  });

  if (!d || !seller) return <p className="label">Opening…</p>;
  const t = totals(d.lines, d.taxes);
  const set = (p: Partial<Draft>) => setD({ ...d, ...p });
  const setLine = (i: number, p: Partial<Line>) =>
    set({ lines: d.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) });
  const setTax = (i: number, p: Partial<TaxLine>) =>
    set({ taxes: d.taxes.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const locked = d.status === "paid" || d.status === "void";

  function pickClient(c: Contact | undefined) {
    if (!c) return set({ contact_id: null, client: {} });
    set({
      contact_id: c.id,
      client: {
        name: c.name,
        company: c.company,
        address: [c.address, c.city].filter(Boolean).join("\n"),
        tax_id: c.tax_id,
        email: c.email,
      },
    });
  }
  function switchCurrency(currency: string) {
    set({
      currency,
      taxes: defaultTaxes(currency, seller!.vat_registered, seller!.default_vat, seller!.timbre, d!.lang),
    });
  }

  async function save(patch: Partial<Draft> = {}): Promise<InvoiceRow | null> {
    setMsg("");
    const cur = { ...d!, ...patch };
    const tt = totals(cur.lines, cur.taxes);
    const row: Record<string, unknown> = {
      kind: cur.kind,
      status: cur.status,
      client: cur.client,
      contact_id: cur.contact_id,
      hat: cur.hat,
      lang: cur.lang,
      currency: cur.currency,
      title: cur.title,
      issued_on: cur.issued_on,
      due_on: cur.due_on || null,
      lines: cur.lines.filter((l) => l.label.trim() || Number(l.unit)),
      taxes: tt.taxes,
      subtotal: tt.subtotal,
      total: tt.total,
      notes: cur.notes,
      from_quote_id: cur.from_quote_id ?? null,
    };
    try {
      let saved: InvoiceRow;
      if (cur.id)
        saved = must(await supabase.from("invoices").update(row).eq("id", cur.id).select().single()) as InvoiceRow;
      else {
        const number = must(await supabase.rpc("next_document_number", { p_kind: cur.kind })) as string;
        saved = must(
          await supabase
            .from("invoices")
            .insert({ ...row, number })
            .select()
            .single(),
        ) as InvoiceRow;
      }
      setD({ ...(saved as Draft), total: Number(saved.total), subtotal: Number(saved.subtotal) });
      qc.invalidateQueries();
      if (!cur.id) nav(`/invoices/${saved.id}`, { replace: true });
      setMsg("Saved.");
      return saved;
    } catch (e) {
      setMsg((e as Error).message);
      return null;
    }
  }

  const link = d.public_token ? `${location.origin}/i/${d.public_token}` : "";
  async function send() {
    const s = await save({ status: d!.status === "draft" ? "sent" : d!.status });
    if (!s) return;
    const url = `${location.origin}/i/${s.public_token}`;
    try {
      await navigator.clipboard.writeText(url);
      setMsg("Marked as sent. Link copied.");
    } catch {
      setMsg(`Marked as sent. Link: ${url}`);
    }
  }
  const wa = () => {
    const w =
      d.lang === "fr"
        ? `Bonjour, voici ${d.kind === "quote" ? "le devis" : "la facture"} ${d.number} : ${link}`
        : `Hi, here is ${d.kind === "quote" ? "the quote" : "invoice"} ${d.number}: ${link}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(w)}`, "_blank", "noopener");
  };
  async function toInvoice() {
    const number = must(await supabase.rpc("next_document_number", { p_kind: "invoice" })) as string;
    const due = new Date();
    due.setDate(due.getDate() + 15);
    const row = {
      kind: "invoice",
      number,
      status: "draft",
      client: d!.client,
      contact_id: d!.contact_id,
      hat: d!.hat,
      lang: d!.lang,
      currency: d!.currency,
      title: d!.title,
      issued_on: iso(new Date()),
      due_on: iso(due),
      lines: d!.lines,
      taxes: d!.taxes,
      subtotal: d!.subtotal,
      total: d!.total,
      notes: d!.notes,
      from_quote_id: d!.id,
    };
    const s = must(await supabase.from("invoices").insert(row).select().single()) as InvoiceRow;
    await supabase.from("invoices").update({ status: "accepted" }).eq("id", d!.id!);
    qc.invalidateQueries();
    setD(null);
    nav(`/invoices/${s.id}`);
  }

  return (
    <>
      <div className="head no-print">
        <div className="t">
          <Link to="/invoices" className="label">
            ← Invoices
          </Link>
          <h1 className="big">{d.number || (d.kind === "quote" ? "New quote" : "New invoice")}</h1>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {d.id && (
            <Confirm
              onConfirm={async () => {
                must(await supabase.from("invoices").delete().eq("id", d.id!));
                qc.invalidateQueries();
                nav("/invoices");
              }}
              ask={d.status === "paid" ? "Tap again: delete (its income stays in Money)" : "Tap again to delete"}
            />
          )}
          {d.id && d.status !== "void" && d.status !== "draft" && d.status !== "paid" && (
            <button type="button" className="btn" onClick={() => save({ status: "void" })}>
              Cancel it
            </button>
          )}
          <button type="button" className="btn" onClick={() => window.print()}>
            PDF
          </button>
          {d.id && d.status !== "draft" && (
            <button type="button" className="btn" onClick={wa}>
              WhatsApp
            </button>
          )}
          {d.kind === "quote" && d.id && d.status !== "accepted" && (
            <button type="button" className="btn" onClick={toInvoice}>
              Make the invoice
            </button>
          )}
          {d.kind === "invoice" && d.id && d.status !== "paid" && d.status !== "draft" && (
            <button type="button" className="btn line" onClick={() => setPaying(true)}>
              Mark paid
            </button>
          )}
          {!locked && d.status === "draft" && (
            <button type="button" className="btn" onClick={() => save()}>
              Save draft
            </button>
          )}
          {!locked && (
            <button type="button" className="btn dark" onClick={d.status === "draft" ? send : () => save()}>
              {d.status === "draft" ? "Save and send" : "Save"}
            </button>
          )}
        </div>
      </div>
      {msg && (
        <p className="small no-print" role="status">
          {msg}
        </p>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 40, alignItems: "flex-start" }}>
        <fieldset
          disabled={locked}
          className="no-print"
          style={{
            flex: "1 1 360px",
            maxWidth: 460,
            border: 0,
            padding: 0,
            margin: 0,
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          <Field label="Client">
            <div style={{ display: "flex", gap: 8 }}>
              <select
                className="input"
                value={d.contact_id ?? ""}
                onChange={(e) => pickClient(contacts.find((c) => c.id === e.target.value))}
              >
                <option value="">—</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company ? `${c.company} · ${c.name}` : c.name}
                  </option>
                ))}
              </select>
              <button type="button" className="btn small" onClick={() => setNewClient(true)}>
                New
              </button>
            </div>
          </Field>
          <Field label="Title">
            <input
              className="input"
              value={d.title}
              onChange={(e) => set({ title: e.target.value })}
              placeholder="Spring campaign · direction and shoot"
            />
          </Field>
          <div className="grid2">
            <Field label="Language">
              <Seg
                label="Language"
                value={d.lang}
                onChange={(lang) =>
                  set({
                    lang,
                    taxes: d.taxes.map((x) => ({
                      ...x,
                      label:
                        x.kind === "fixed" && /stamp|timbre/i.test(x.label)
                          ? lang === "fr"
                            ? "Timbre fiscal"
                            : "Stamp duty"
                          : x.kind === "rate" && /vat|tva/i.test(x.label)
                            ? `${lang === "fr" ? "TVA" : "VAT"} ${x.value}%`
                            : x.label,
                    })),
                  })
                }
                options={[
                  { id: "en", name: "English" },
                  { id: "fr", name: "Français" },
                ]}
              />
            </Field>
            <Field label="Currency">
              <Seg
                label="Currency"
                value={d.currency}
                onChange={switchCurrency}
                options={[
                  { id: "TND", name: "TND" },
                  { id: "EUR", name: "EUR" },
                  { id: "USD", name: "USD" },
                ]}
              />
            </Field>
          </div>
          <div className="grid3">
            <Field label="Issued">
              <input
                className="input"
                type="date"
                value={d.issued_on}
                onChange={(e) => set({ issued_on: e.target.value })}
              />
            </Field>
            <Field label={d.kind === "quote" ? "Valid until" : "Due"}>
              <input
                className="input"
                type="date"
                value={d.due_on ?? ""}
                onChange={(e) => set({ due_on: e.target.value || null })}
              />
            </Field>
            <Field label="Hat">
              <select className="input" value={d.hat} onChange={(e) => set({ hat: e.target.value as Hat })}>
                {HATS.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="sec-head">
            <h2 className="sec">Lines</h2>
            <button
              type="button"
              className="btn small"
              onClick={() => set({ lines: [...d.lines, { label: "", qty: 1, unit: 0, taxed: true }] })}
            >
              Add a line
            </button>
          </div>
          {d.lines.map((l, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 8,
                paddingBottom: 14,
                borderBottom: "1px solid var(--hair)",
              }}
            >
              <input
                className="input"
                placeholder="What"
                value={l.label}
                onChange={(e) => setLine(i, { label: e.target.value })}
                aria-label={`Line ${i + 1}`}
              />
              <textarea
                className="input"
                style={{ minHeight: 44 }}
                placeholder="Detail (optional)"
                value={l.detail ?? ""}
                onChange={(e) => setLine(i, { detail: e.target.value })}
                aria-label={`Line ${i + 1} detail`}
              />
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "70px minmax(0,1fr) auto auto",
                  gap: 8,
                  alignItems: "center",
                }}
              >
                <input
                  className="input num"
                  inputMode="decimal"
                  value={l.qty}
                  onChange={(e) => setLine(i, { qty: Number(e.target.value.replace(",", ".")) || 0 })}
                  aria-label="Quantity"
                />
                <input
                  className="input num"
                  inputMode="decimal"
                  value={l.unit || ""}
                  placeholder="Unit price"
                  onChange={(e) => setLine(i, { unit: Number(e.target.value.replace(",", ".")) || 0 })}
                  aria-label="Unit price"
                />
                <label className="small" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input
                    type="checkbox"
                    checked={l.taxed !== false}
                    onChange={(e) => setLine(i, { taxed: e.target.checked })}
                  />
                  taxed
                </label>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => set({ lines: d.lines.filter((_, j) => j !== i) })}
                  aria-label="Remove line"
                >
                  Remove
                </button>
              </div>
            </div>
          ))}

          <div className="sec-head">
            <h2 className="sec">Taxes</h2>
            <div className="chips">
              <button
                type="button"
                className="chip"
                onClick={() =>
                  set({
                    taxes: [
                      ...d.taxes,
                      {
                        label: d.lang === "fr" ? `TVA ${seller.default_vat}%` : `VAT ${seller.default_vat}%`,
                        kind: "rate",
                        value: seller.default_vat,
                      },
                    ],
                  })
                }
              >
                + VAT
              </button>
              <button
                type="button"
                className="chip"
                onClick={() =>
                  set({
                    taxes: [
                      ...d.taxes,
                      { label: d.lang === "fr" ? "Timbre fiscal" : "Stamp duty", kind: "fixed", value: seller.timbre },
                    ],
                  })
                }
              >
                + Stamp
              </button>
              <button
                type="button"
                className="chip"
                onClick={() =>
                  set({
                    taxes: [
                      ...d.taxes,
                      {
                        label: d.lang === "fr" ? "Retenue à la source 3%" : "Withholding 3%",
                        kind: "withhold",
                        value: 3,
                      },
                    ],
                  })
                }
              >
                + Withholding
              </button>
            </div>
          </div>
          {d.taxes.length === 0 && <p className="small">No taxes on this one.</p>}
          {d.taxes.map((x, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 90px auto", gap: 8 }}>
              <input
                className="input"
                value={x.label}
                onChange={(e) => setTax(i, { label: e.target.value })}
                aria-label="Tax name"
              />
              <input
                className="input num"
                value={x.value}
                onChange={(e) => setTax(i, { value: Number(e.target.value.replace(",", ".")) || 0 })}
                aria-label={x.kind === "fixed" ? "Amount" : "Percent"}
              />
              <button
                type="button"
                className="btn small"
                onClick={() => set({ taxes: d.taxes.filter((_, j) => j !== i) })}
              >
                Remove
              </button>
            </div>
          ))}
          <Field label="Notes">
            <textarea
              className="input"
              value={d.notes}
              onChange={(e) => set({ notes: e.target.value })}
              placeholder={d.kind === "quote" ? "50% deposit to book the dates, balance on delivery." : ""}
            />
          </Field>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 20,
              fontWeight: 700,
              paddingTop: 12,
              borderTop: "1px solid var(--line)",
            }}
          >
            <span>{t.withholds ? "Net to pay" : "Total"}</span>
            <span className="num">{money(t.total, d.currency, d.lang)}</span>
          </div>
          {link && (
            <p className="small">
              Client link:{" "}
              <a
                href={link}
                target="_blank"
                rel="noreferrer"
                style={{ wordBreak: "break-all", textDecoration: "underline" }}
              >
                {link}
              </a>
            </p>
          )}
        </fieldset>

        <div
          className="doc-wrap"
          style={{
            flex: "2 1 520px",
            minWidth: 0,
            border: "1px solid var(--hair)",
            borderRadius: 4,
            overflow: "hidden",
          }}
        >
          <InvoiceDoc doc={{ ...d, total: t.total, subtotal: t.subtotal }} seller={seller} />
        </div>
      </div>
      <style>{`@media print { .doc-wrap { border: 0 !important; } }`}</style>
      {paying && d.id && (
        <PaidSheet
          inv={d as Draft & { id: string }}
          onClose={() => setPaying(false)}
          onDone={(on) => {
            setD({ ...d, status: "paid", paid_on: on });
            setPaying(false);
            qc.invalidateQueries();
          }}
        />
      )}
      {newClient && (
        <ClientSheet
          onClose={() => setNewClient(false)}
          onSaved={(c) => {
            pickClient(c);
            setNewClient(false);
          }}
        />
      )}
    </>
  );
}

function PaidSheet({
  inv,
  onClose,
  onDone,
}: {
  inv: Draft & { id: string };
  onClose: () => void;
  onDone: (on: string) => void;
}) {
  const accounts = (useAccounts().data ?? []).filter((a) => !a.archived);
  const fx = useSettings().data?.fx ?? {};
  const match = accounts.find((a) => a.currency === inv.currency) ?? accounts[0];
  const [account, setAccount] = useState(match?.id ?? "");
  const [on, setOn] = useState(iso(new Date()));
  const [method, setMethod] = useState("transfer");
  const [err, setErr] = useState("");
  async function submit() {
    const { error } = await supabase.rpc("mark_invoice_paid", {
      p_invoice: inv.id,
      p_account: account || null,
      p_on: on,
      p_method: method,
      p_rate: rateOf(inv.currency, fx),
    });
    if (error) setErr(error.message);
    else onDone(on);
  }
  return (
    <Sheet
      title="Paid"
      onClose={onClose}
      foot={
        <button type="button" className="btn dark" onClick={submit}>
          Mark paid
        </button>
      }
    >
      <p>
        {money(inv.total, inv.currency, "en")} goes into your money as income, tagged{" "}
        {HATS.find((h) => h.id === inv.hat)?.name}.
      </p>
      <Field label="Into">
        <select className="input" value={account} onChange={(e) => setAccount(e.target.value)}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} · {a.currency}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid2">
        <Field label="Date">
          <input className="input" type="date" value={on} onChange={(e) => setOn(e.target.value)} />
        </Field>
        <Field label="How">
          <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="transfer">Bank transfer</option>
            <option value="cash">Cash</option>
            <option value="cheque">Cheque</option>
            <option value="d17">D17</option>
            <option value="flouci">Flouci</option>
            <option value="konnect">Konnect</option>
          </select>
        </Field>
      </div>
      {err && <p className="err">{err}</p>}
    </Sheet>
  );
}

export function ClientSheet({ onClose, onSaved }: { onClose: () => void; onSaved: (c: Contact) => void }) {
  const save = useSave("contacts");
  const [c, setC] = useState({ name: "", company: "", email: "", phone: "", address: "", city: "", tax_id: "" });
  return (
    <Sheet
      title="New client"
      onClose={onClose}
      foot={
        <button
          type="button"
          className="btn dark"
          disabled={!c.name.trim()}
          onClick={async () => {
            const r = await save.mutateAsync({ ...c, tags: ["client"] });
            onSaved(r as unknown as Contact);
          }}
        >
          Save
        </button>
      }
    >
      <div className="grid2">
        <Field label="Name">
          <input className="input" autoFocus value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} />
        </Field>
        <Field label="Company">
          <input className="input" value={c.company} onChange={(e) => setC({ ...c, company: e.target.value })} />
        </Field>
      </div>
      <div className="grid2">
        <Field label="Email">
          <input
            className="input"
            type="email"
            value={c.email}
            onChange={(e) => setC({ ...c, email: e.target.value })}
          />
        </Field>
        <Field label="Phone / WhatsApp">
          <input className="input" value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} />
        </Field>
      </div>
      <Field label="Address">
        <textarea className="input" value={c.address} onChange={(e) => setC({ ...c, address: e.target.value })} />
      </Field>
      <div className="grid2">
        <Field label="City">
          <input className="input" value={c.city} onChange={(e) => setC({ ...c, city: e.target.value })} />
        </Field>
        <Field label="Matricule fiscal">
          <input className="input" value={c.tax_id} onChange={(e) => setC({ ...c, tax_id: e.target.value })} />
        </Field>
      </div>
    </Sheet>
  );
}

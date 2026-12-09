import { longDate, money, totals, WORDS, type Doc, type Seller } from "./model";

/** The printed document: the same in the editor, the PDF and the client's link. Heni's site look. */
export function InvoiceDoc({ doc, seller }: { doc: Doc; seller: Seller }) {
  const w = WORDS[doc.lang];
  const t = totals(doc.lines, doc.taxes);
  const lbl = {
    fontFamily: "var(--mono)",
    fontSize: 12,
    letterSpacing: "0.08em",
    textTransform: "uppercase" as const,
    color: "var(--paper-ink-2)",
  };
  const cell = { padding: "10px 0", borderBottom: "1px solid #e8e8e8", verticalAlign: "top" as const };
  return (
    <article
      className="invoice-doc"
      style={{
        background: "#fff",
        color: "var(--paper-ink)",
        padding: "56px 56px 48px",
        fontSize: 14,
        lineHeight: 1.5,
        display: "flex",
        flexDirection: "column",
        gap: 36,
        minHeight: 1000,
      }}
    >
      <header style={{ display: "flex", justifyContent: "space-between", gap: 24, alignItems: "flex-start" }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em" }}>{seller.legal_name}</div>
          <div>{seller.trade_line}</div>
          <div style={{ whiteSpace: "pre-line", marginTop: 6 }}>{seller.address}</div>
          <div>
            {seller.email}
            {seller.phone ? ` · ${seller.phone}` : ""}
          </div>
          {seller.tax_id && (
            <div>
              {w.taxId}: {seller.tax_id}
            </div>
          )}
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: "var(--t-title)", fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1 }}>
            {doc.kind === "quote" ? w.quote : w.invoice}
          </div>
          <div style={{ ...lbl, marginTop: 10 }}>{doc.number}</div>
          {doc.status === "paid" && (
            <div
              style={{
                marginTop: 10,
                display: "inline-block",
                padding: "4px 10px",
                borderRadius: 999,
                background: "var(--lilac-hi)",
                color: "var(--accent-on-light)",
                fontFamily: "var(--mono)",
                fontSize: 12,
              }}
            >
              {w.paid.toUpperCase()} {doc.paid_on ? longDate(doc.paid_on, doc.lang) : ""}
            </div>
          )}
        </div>
      </header>

      <section
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 24,
          borderTop: "1px solid #0a0a0a",
          paddingTop: 16,
        }}
      >
        <div>
          <div style={lbl}>{w.billed}</div>
          <div style={{ fontWeight: 700, marginTop: 4 }}>{doc.client.company || doc.client.name}</div>
          {doc.client.company && doc.client.name && <div>{doc.client.name}</div>}
          {doc.client.address && <div style={{ whiteSpace: "pre-line" }}>{doc.client.address}</div>}
          {doc.client.tax_id && (
            <div>
              {w.taxId}: {doc.client.tax_id}
            </div>
          )}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "auto auto", gap: "4px 16px", alignContent: "start" }}>
          <span style={lbl}>{w.issued}</span>
          <span>{longDate(doc.issued_on, doc.lang)}</span>
          {doc.due_on && (
            <>
              <span style={lbl}>{doc.kind === "quote" ? w.valid : w.due}</span>
              <span>{longDate(doc.due_on, doc.lang)}</span>
            </>
          )}
        </div>
      </section>

      {doc.title && <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-0.01em" }}>{doc.title}</div>}

      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th style={{ ...lbl, textAlign: "left", paddingBottom: 8, borderBottom: "1px solid #0a0a0a" }}>{w.item}</th>
            <th style={{ ...lbl, textAlign: "right", paddingBottom: 8, borderBottom: "1px solid #0a0a0a", width: 50 }}>
              {w.qty}
            </th>
            <th style={{ ...lbl, textAlign: "right", paddingBottom: 8, borderBottom: "1px solid #0a0a0a", width: 130 }}>
              {w.unit}
            </th>
            <th style={{ ...lbl, textAlign: "right", paddingBottom: 8, borderBottom: "1px solid #0a0a0a", width: 140 }}>
              {w.amount}
            </th>
          </tr>
        </thead>
        <tbody>
          {doc.lines.map((l, i) => (
            <tr key={i}>
              <td style={cell}>
                <div style={{ fontWeight: 700 }}>{l.label}</div>
                {l.detail && <div style={{ whiteSpace: "pre-line" }}>{l.detail}</div>}
              </td>
              <td style={{ ...cell, textAlign: "right" }} className="num">
                {l.qty}
              </td>
              <td style={{ ...cell, textAlign: "right" }} className="num">
                {money(Number(l.unit), doc.currency, doc.lang)}
              </td>
              <td style={{ ...cell, textAlign: "right" }} className="num">
                {money(Number(l.qty) * Number(l.unit), doc.currency, doc.lang)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <section style={{ display: "flex", justifyContent: "flex-end" }}>
        <div style={{ width: 320, display: "grid", gridTemplateColumns: "1fr auto", gap: "6px 16px" }}>
          <span>{w.subtotal}</span>
          <span className="num" style={{ textAlign: "right" }}>
            {money(t.subtotal, doc.currency, doc.lang)}
          </span>
          {t.taxes
            .filter((x) => x.kind !== "withhold")
            .map((x, i) => (
              <Pair key={i} a={x.label} b={money(x.amount ?? 0, doc.currency, doc.lang)} />
            ))}
          {t.withholds && (
            <>
              <span style={{ fontWeight: 700 }}>{w.gross}</span>
              <span className="num" style={{ textAlign: "right", fontWeight: 700 }}>
                {money(t.gross, doc.currency, doc.lang)}
              </span>
            </>
          )}
          {t.taxes
            .filter((x) => x.kind === "withhold")
            .map((x, i) => (
              <Pair key={"w" + i} a={x.label} b={"−" + money(x.amount ?? 0, doc.currency, doc.lang)} />
            ))}
          <span style={{ gridColumn: "1 / -1", borderTop: "1px solid #0a0a0a", marginTop: 4 }} />
          <span style={{ fontSize: 20, fontWeight: 700 }}>{t.withholds ? w.net : w.total}</span>
          <span className="num" style={{ fontSize: 20, fontWeight: 700, textAlign: "right" }}>
            {money(t.total, doc.currency, doc.lang)}
          </span>
        </div>
      </section>

      {(seller.rib || seller.iban || doc.notes) && (
        <section style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 32, marginTop: "auto" }}>
          {(seller.rib || seller.iban) && doc.kind === "invoice" ? (
            <div>
              <div style={lbl}>{w.pay}</div>
              {seller.bank_name && (
                <div style={{ marginTop: 4 }}>
                  {w.bank}: {seller.bank_name}
                </div>
              )}
              {seller.rib && <div className="num">RIB: {seller.rib}</div>}
              {seller.iban && <div className="num">IBAN: {seller.iban}</div>}
              {seller.bic && <div className="num">BIC: {seller.bic}</div>}
            </div>
          ) : (
            <div />
          )}
          {doc.notes && (
            <div>
              <div style={lbl}>{w.notes}</div>
              <div style={{ whiteSpace: "pre-line", marginTop: 4 }}>{doc.notes}</div>
            </div>
          )}
        </section>
      )}
      <footer
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 16,
          borderTop: "1px solid #e8e8e8",
          paddingTop: 12,
          ...lbl,
        }}
      >
        <span>{seller.footer || w.thanks}</span>
        <span>henibarhoumi.com</span>
      </footer>
    </article>
  );
}

function Pair({ a, b }: { a: string; b: string }) {
  return (
    <>
      <span>{a}</span>
      <span className="num" style={{ textAlign: "right" }}>
        {b}
      </span>
    </>
  );
}

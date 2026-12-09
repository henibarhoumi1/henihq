import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Confirm, Field, Sheet } from "@/components/Sheet";
import { useContacts, useRemove, useSave, type Contact } from "@/lib/api";
import { iso } from "@/lib/money";
import { dueContacts, waNumber } from "./model";

const TAGS = ["client", "crew", "agency", "brand", "talent", "producer", "friend", "family"];

export function ContactsPage() {
  const contacts = useContacts().data ?? [];
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [open, setOpen] = useState<Contact | null | "new">(null);
  const today = iso(new Date());
  const due = dueContacts(contacts, today);
  const list = useMemo(
    () =>
      contacts.filter(
        (c) =>
          (!tag || c.tags.includes(tag)) &&
          (!q ||
            [c.name, c.company, c.role, c.city, c.email, c.instagram]
              .join(" ")
              .toLowerCase()
              .includes(q.toLowerCase())),
      ),
    [contacts, q, tag],
  );

  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Work</div>
          <h1 className="big">Contacts</h1>
          <p className="lede">Clients, crew, agencies, friends and family, in one place.</p>
        </div>
        <button type="button" className="btn dark" onClick={() => setOpen("new")}>
          New contact
        </button>
      </div>
      {due.length > 0 && (
        <section>
          <div className="sec-head">
            <h2 className="sec">Time to reach out</h2>
          </div>
          {due.slice(0, 5).map((c) => (
            <ContactRow
              key={c.id}
              c={c}
              onOpen={() => setOpen(c)}
              extra={
                c.last_contact_on ? `last ${c.last_contact_on} · every ${c.keep_in_touch_days} days` : "never logged"
              }
            />
          ))}
        </section>
      )}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <input
          className="input"
          placeholder="Search name, company, city…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ maxWidth: 320 }}
          aria-label="Search contacts"
        />
        <div className="chips">
          {TAGS.map((t) => (
            <button
              type="button"
              key={t}
              className={"chip" + (tag === t ? " on" : "")}
              onClick={() => setTag(tag === t ? "" : t)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      <section>
        <div className="label" style={{ paddingBottom: 8, borderBottom: "1px solid var(--line)" }}>
          {list.length} {list.length === 1 ? "person" : "people"}
        </div>
        {list.length === 0 && <p className="empty">Nobody here yet.</p>}
        {list.map((c) => (
          <ContactRow key={c.id} c={c} onOpen={() => setOpen(c)} />
        ))}
      </section>
      {open && <ContactSheet contact={open === "new" ? null : open} onClose={() => setOpen(null)} />}
    </>
  );
}

function ContactRow({ c, onOpen, extra }: { c: Contact; onOpen: () => void; extra?: string }) {
  return (
    <button type="button" className="row click" onClick={onOpen}>
      <div className="r-main">
        <div className="r-title">
          {c.name}
          {c.company ? <span style={{ fontWeight: 400 }}> · {c.company}</span> : null}
        </div>
        <div className="r-sub">
          {extra ??
            ([c.role, c.city, c.day_rate ? `${c.day_rate} TND/day` : ""].filter(Boolean).join(" · ") ||
              c.email ||
              c.phone ||
              "—")}
        </div>
      </div>
      <div className="chips" style={{ justifyContent: "flex-end" }}>
        {c.tags.slice(0, 3).map((t) => (
          <span key={t} className="tag">
            {t.toUpperCase()}
          </span>
        ))}
      </div>
    </button>
  );
}

export function ContactSheet({
  contact,
  onClose,
  onSaved,
}: {
  contact: Contact | null;
  onClose: () => void;
  onSaved?: (c: Contact) => void;
}) {
  const save = useSave("contacts");
  const remove = useRemove("contacts");
  const [c, setC] = useState<Partial<Contact>>(
    contact ?? {
      name: "",
      company: "",
      tags: [],
      role: "",
      email: "",
      phone: "",
      instagram: "",
      city: "",
      address: "",
      tax_id: "",
      notes: "",
      how_met: "",
      keep_in_touch_days: null,
      day_rate: null,
      birthday: null,
    },
  );
  const [err, setErr] = useState("");
  const set = (p: Partial<Contact>) => setC({ ...c, ...p });
  const today = iso(new Date());
  async function submit(extra: Partial<Contact> = {}) {
    if (!c.name?.trim()) return setErr("A name.");
    const row = { ...c, ...extra, name: c.name.trim() } as Record<string, unknown>;
    for (const k of ["created_at", "updated_at"]) delete row[k];
    try {
      const r = await save.mutateAsync(row);
      onSaved?.(r as unknown as Contact);
      onClose();
    } catch (x) {
      setErr((x as Error).message);
    }
  }
  const wa = waNumber(c.phone ?? "");
  return (
    <Sheet
      title={contact ? contact.name : "New contact"}
      onClose={onClose}
      foot={
        <>
          {contact && (
            <Confirm
              ask="Tap again: delete (their invoices and entries stay)"
              onConfirm={async () => {
                await remove.mutateAsync(contact.id);
                onClose();
              }}
            />
          )}
          <button type="button" className="btn dark" onClick={() => submit()}>
            Save
          </button>
        </>
      }
    >
      {contact && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {wa && (
            <a className="btn small" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">
              WhatsApp
            </a>
          )}
          {c.email && (
            <a className="btn small" href={`mailto:${c.email}`}>
              Email
            </a>
          )}
          {c.instagram && (
            <a
              className="btn small"
              href={`https://instagram.com/${c.instagram.replace(/^@/, "")}`}
              target="_blank"
              rel="noreferrer"
            >
              Instagram
            </a>
          )}
          <button type="button" className="btn small line" onClick={() => submit({ last_contact_on: today })}>
            Talked today
          </button>
          <Link className="btn small" to={`/invoices/new?kind=quote&contact=${contact.id}`}>
            New quote
          </Link>
        </div>
      )}
      <div className="grid2">
        <Field label="Name">
          <input
            className="input"
            autoFocus={!contact}
            value={c.name}
            onChange={(e) => set({ name: e.target.value })}
          />
        </Field>
        <Field label="Company">
          <input className="input" value={c.company} onChange={(e) => set({ company: e.target.value })} />
        </Field>
      </div>
      <div className="chips">
        {TAGS.map((t) => (
          <button
            type="button"
            key={t}
            className={"chip" + (c.tags?.includes(t) ? " on" : "")}
            onClick={() => set({ tags: c.tags?.includes(t) ? c.tags.filter((x) => x !== t) : [...(c.tags ?? []), t] })}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="grid2">
        <Field label="Role">
          <input
            className="input"
            value={c.role}
            onChange={(e) => set({ role: e.target.value })}
            placeholder="DOP, brand manager…"
          />
        </Field>
        <Field label="City">
          <input className="input" value={c.city} onChange={(e) => set({ city: e.target.value })} />
        </Field>
      </div>
      <div className="grid2">
        <Field label="Phone / WhatsApp">
          <input className="input" value={c.phone} onChange={(e) => set({ phone: e.target.value })} />
        </Field>
        <Field label="Email">
          <input className="input" type="email" value={c.email} onChange={(e) => set({ email: e.target.value })} />
        </Field>
      </div>
      <div className="grid2">
        <Field label="Instagram">
          <input
            className="input"
            value={c.instagram}
            onChange={(e) => set({ instagram: e.target.value })}
            placeholder="@handle"
          />
        </Field>
        <Field label="Day rate (TND)">
          <input
            className="input num"
            inputMode="decimal"
            value={c.day_rate ?? ""}
            onChange={(e) => set({ day_rate: e.target.value ? Number(e.target.value) : null })}
          />
        </Field>
      </div>
      <div className="grid2">
        <Field label="Keep in touch every (days)">
          <input
            className="input num"
            inputMode="numeric"
            value={c.keep_in_touch_days ?? ""}
            onChange={(e) => set({ keep_in_touch_days: e.target.value ? Number(e.target.value) : null })}
            placeholder="e.g. 42"
          />
        </Field>
        <Field label="Birthday">
          <input
            className="input"
            type="date"
            value={c.birthday ?? ""}
            onChange={(e) => set({ birthday: e.target.value || null })}
          />
        </Field>
      </div>
      <Field label="How you met">
        <input className="input" value={c.how_met} onChange={(e) => set({ how_met: e.target.value })} />
      </Field>
      <Field label="Address">
        <textarea
          className="input"
          style={{ minHeight: 60 }}
          value={c.address}
          onChange={(e) => set({ address: e.target.value })}
        />
      </Field>
      <Field label="Matricule fiscal">
        <input className="input" value={c.tax_id} onChange={(e) => set({ tax_id: e.target.value })} />
      </Field>
      <Field label="Notes">
        <textarea className="input" value={c.notes} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
      {err && <p className="err">{err}</p>}
    </Sheet>
  );
}

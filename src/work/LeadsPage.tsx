import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Confirm, Field, Seg, Sheet } from "@/components/Sheet";
import { fmt, HATS, iso } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import { useLeads, useTemplates } from "./api";
import { addDays, dueLeads, fill, isOpen, SOURCES, STAGES, waNumber, type Lead, type Stage } from "./model";

export function LeadsPage() {
  const leads = useLeads().data ?? [];
  const [open, setOpen] = useState<Lead | null | "new">(null);
  const [tpl, setTpl] = useState(false);
  const [view, setView] = useState<"board" | "list">(() => (window.innerWidth < 760 ? "list" : "board"));
  const today = iso(new Date());
  const due = dueLeads(leads, today);
  const openLeads = leads.filter(isOpen);
  const pipeline = openLeads.filter((l) => l.currency === "TND").reduce((t, l) => t + (l.value ?? 0), 0);
  const year = String(new Date().getFullYear());
  const won = leads.filter((l) => l.stage === "won" && l.won_on?.startsWith(year));

  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Work</div>
          <h1 className="big">Leads</h1>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={() => setTpl(true)}>
            Messages
          </button>
          {due.length > 0 && (
            <Link to="/leads/session" className="btn line">
              Outreach session · {due.length}
            </Link>
          )}
          <button type="button" className="btn dark" onClick={() => setOpen("new")}>
            New lead
          </button>
        </div>
      </div>
      <section className="stats" style={{ ["--cols" as string]: 3 }}>
        <div>
          <span className="label">Open</span>
          <span className="stat">{openLeads.length}</span>
          <span className="small">
            {pipeline ? `${fmt(pipeline)} TND in play` : "Add a value to see what's in play"}
          </span>
        </div>
        <div>
          <span className="label violet">Due today</span>
          <span className="stat" style={{ color: due.length ? "var(--violet-ink)" : undefined }}>
            {due.length}
          </span>
          <span className="small">follow-ups and new ones</span>
        </div>
        <div>
          <span className="label">Won in {year}</span>
          <span className="stat">{won.length}</span>
          <span className="small">{leads.filter((l) => l.stage === "lost").length} lost</span>
        </div>
      </section>
      <Seg
        label="View"
        value={view}
        onChange={setView}
        options={[
          { id: "board", name: "Board" },
          { id: "list", name: "List" },
        ]}
      />

      {view === "board" ? (
        <div
          style={{
            display: "grid",
            gridAutoFlow: "column",
            gridAutoColumns: "minmax(220px, 1fr)",
            gap: 14,
            overflowX: "auto",
            paddingBottom: 8,
          }}
        >
          {STAGES.map((s) => {
            const col = leads.filter((l) => l.stage === s.id);
            return (
              <div key={s.id} style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    paddingBottom: 8,
                    borderBottom: "1px solid var(--line)",
                  }}
                >
                  <b>{s.name}</b>
                  <span className="label">{col.length}</span>
                </div>
                {col.slice(0, 30).map((l) => (
                  <LeadCard key={l.id} l={l} today={today} onOpen={() => setOpen(l)} />
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <section>
          {leads.length === 0 && (
            <p className="empty">No leads yet. Inquiries from henibarhoumi.com will land here too.</p>
          )}
          {[...due, ...leads.filter((l) => !due.includes(l))].map((l) => (
            <button key={l.id} type="button" className="row click" onClick={() => setOpen(l)}>
              <div className="r-main">
                <div className="r-title">{l.company || l.name}</div>
                <div className="r-sub">
                  {STAGES.find((s) => s.id === l.stage)?.name} · {l.next_action || l.kind || l.source}
                </div>
              </div>
              <Due l={l} today={today} />
            </button>
          ))}
        </section>
      )}
      {open && <LeadSheet lead={open === "new" ? null : open} onClose={() => setOpen(null)} />}
      {tpl && <TemplatesSheet onClose={() => setTpl(false)} />}
    </>
  );
}

function TemplatesSheet({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const list = useTemplates().data ?? [];
  const [edit, setEdit] = useState<{ id?: string; name: string; body: string } | null>(null);
  async function save() {
    if (!edit?.name.trim() || !edit.body.trim()) return;
    must(
      edit.id
        ? await supabase.from("message_templates").update({ name: edit.name, body: edit.body }).eq("id", edit.id)
        : await supabase.from("message_templates").insert({ name: edit.name, body: edit.body, position: list.length }),
    );
    qc.invalidateQueries({ queryKey: ["templates"] });
    setEdit(null);
  }
  if (edit)
    return (
      <Sheet
        title={edit.id ? edit.name : "New message"}
        onClose={() => setEdit(null)}
        foot={
          <>
            {edit.id && (
              <Confirm
                onConfirm={async () => {
                  must(await supabase.from("message_templates").delete().eq("id", edit.id!));
                  qc.invalidateQueries({ queryKey: ["templates"] });
                  setEdit(null);
                }}
              />
            )}
            <button type="button" className="btn dark" onClick={save}>
              Save
            </button>
          </>
        }
      >
        <Field label="Name">
          <input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
        </Field>
        <Field label="Message">
          <textarea
            className="input"
            style={{ minHeight: 200 }}
            value={edit.body}
            onChange={(e) => setEdit({ ...edit, body: e.target.value })}
          />
        </Field>
        <p className="small">
          {"{first}"} becomes their first name, {"{company}"} the company, {"{date}"} a day you type when sending.
        </p>
      </Sheet>
    );
  return (
    <Sheet
      title="Messages"
      onClose={onClose}
      foot={
        <button type="button" className="btn dark" onClick={() => setEdit({ name: "", body: "" })}>
          New message
        </button>
      }
    >
      {list.map((t) => (
        <button key={t.id} type="button" className="row click" onClick={() => setEdit(t)}>
          <div className="r-main">
            <div className="r-title">{t.name}</div>
            <div className="r-sub">{t.body.slice(0, 90)}…</div>
          </div>
        </button>
      ))}
    </Sheet>
  );
}

function Due({ l, today }: { l: Lead; today: string }) {
  if (!isOpen(l))
    return l.value ? (
      <span className="num small">
        {fmt(l.value)} {l.currency}
      </span>
    ) : null;
  if (!l.next_on) return l.stage === "new" ? <span className="tag">NEW</span> : null;
  const late = l.next_on < today;
  return (
    <span
      className="tag"
      style={
        l.next_on > today
          ? { background: "var(--surface-2)", color: "var(--ink)" }
          : late
            ? { background: "var(--danger-soft)", color: "var(--danger)" }
            : {}
      }
    >
      {l.next_on === today
        ? "TODAY"
        : late
          ? "LATE"
          : new Date(l.next_on + "T00:00")
              .toLocaleDateString("en-GB", { day: "numeric", month: "short" })
              .toUpperCase()}
    </span>
  );
}

function LeadCard({ l, today, onOpen }: { l: Lead; today: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      className="card"
      onClick={onOpen}
      style={{ display: "flex", flexDirection: "column", gap: 6, padding: 12 }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <b style={{ fontSize: 14 }}>{l.company || l.name}</b>
        <Due l={l} today={today} />
      </div>
      {l.company && <span className="small">{l.name}</span>}
      <span className="small">{l.next_action || l.kind || l.source}</span>
      {l.value ? (
        <span className="num small" style={{ fontWeight: 700 }}>
          {fmt(l.value)} {l.currency}
        </span>
      ) : null}
    </button>
  );
}

export function LeadSheet({ lead, onClose, onDone }: { lead: Lead | null; onClose: () => void; onDone?: () => void }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const today = iso(new Date());
  const [l, setL] = useState<Partial<Lead>>(
    lead ?? {
      name: "",
      company: "",
      email: "",
      phone: "",
      instagram: "",
      source: "instagram",
      stage: "new",
      kind: "",
      value: null,
      currency: "TND",
      hat: "freelance",
      next_on: today,
      next_action: "First message",
      notes: "",
      log: [],
    },
  );
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const set = (p: Partial<Lead>) => setL({ ...l, ...p });

  async function save(extra: Partial<Lead> = {}, close = true) {
    if (!l.name?.trim()) {
      setErr("A name.");
      return null;
    }
    const row = { ...l, ...extra, name: l.name.trim() } as Record<string, unknown>;
    for (const k of ["created_at", "updated_at"]) delete row[k];
    try {
      const r = (
        row.id
          ? must(
              await supabase
                .from("leads")
                .update(row)
                .eq("id", row.id as string)
                .select()
                .single(),
            )
          : must(await supabase.from("leads").insert(row).select().single())
      ) as Lead;
      setL(r);
      qc.invalidateQueries({ queryKey: ["leads"] });
      if (close) {
        onDone?.();
        onClose();
      }
      return r;
    } catch (x) {
      setErr((x as Error).message);
      return null;
    }
  }
  const addLog = (kind: string, text: string) => [...(l.log ?? []), { at: new Date().toISOString(), kind, text }];

  async function makeClient() {
    let contactId = l.contact_id;
    if (!contactId) {
      const c = must(
        await supabase
          .from("contacts")
          .insert({
            name: l.name,
            company: l.company ?? "",
            email: l.email ?? "",
            phone: l.phone ?? "",
            instagram: l.instagram ?? "",
            tags: ["client"],
            how_met: `Lead · ${l.source}`,
          })
          .select()
          .single(),
      ) as { id: string };
      contactId = c.id;
    }
    const r = await save(
      {
        contact_id: contactId,
        stage: "won",
        won_on: today,
        next_on: null,
        next_action: "",
        log: addLog("won", "Won. Now a client."),
      },
      false,
    );
    if (r) {
      qc.invalidateQueries();
      onClose();
      nav(`/invoices/new?kind=quote&contact=${contactId}`);
    }
  }

  return (
    <Sheet
      title={lead ? lead.company || lead.name : "New lead"}
      onClose={onClose}
      foot={
        <>
          {lead && (
            <Confirm
              onConfirm={async () => {
                must(await supabase.from("leads").delete().eq("id", lead.id));
                qc.invalidateQueries({ queryKey: ["leads"] });
                onDone?.();
                onClose();
              }}
            />
          )}
          {lead && isOpen(lead) && (
            <button type="button" className="btn" onClick={makeClient}>
              Won: make client
            </button>
          )}
          <button type="button" className="btn dark" onClick={() => save()}>
            Save
          </button>
        </>
      }
    >
      <div style={{ overflowX: "auto" }}>
        <Seg label="Stage" value={l.stage as Stage} onChange={(stage) => set({ stage })} options={STAGES} />
      </div>
      {lead && (
        <Composer
          l={l as Lead}
          onSent={(text, channel) =>
            save(
              {
                log: addLog(channel, text.slice(0, 140)),
                stage: l.stage === "new" ? "contacted" : l.stage,
                next_on: addDays(today, 3),
                next_action: "Follow up",
              },
              false,
            )
          }
        />
      )}
      <div className="grid2">
        <Field label="Name">
          <input className="input" autoFocus={!lead} value={l.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Company">
          <input className="input" value={l.company} onChange={(e) => set({ company: e.target.value })} />
        </Field>
      </div>
      <div className="grid3">
        <Field label="Phone">
          <input className="input" value={l.phone} onChange={(e) => set({ phone: e.target.value })} />
        </Field>
        <Field label="Email">
          <input className="input" value={l.email} onChange={(e) => set({ email: e.target.value })} />
        </Field>
        <Field label="Instagram">
          <input className="input" value={l.instagram} onChange={(e) => set({ instagram: e.target.value })} />
        </Field>
      </div>
      <div className="grid3">
        <Field label="Source">
          <select
            className="input"
            value={l.source}
            onChange={(e) => set({ source: e.target.value as Lead["source"] })}
          >
            {SOURCES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>
        <Field label="What kind of work">
          <input
            className="input"
            value={l.kind}
            onChange={(e) => set({ kind: e.target.value })}
            placeholder="Campaign film"
          />
        </Field>
        <Field label="Hat">
          <select className="input" value={l.hat} onChange={(e) => set({ hat: e.target.value })}>
            {HATS.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="grid2">
        <Field label="Worth (estimate)">
          <input
            className="input num"
            inputMode="decimal"
            value={l.value ?? ""}
            onChange={(e) => set({ value: e.target.value ? Number(e.target.value) : null })}
          />
        </Field>
        <Field label="Currency">
          <Seg
            label="Currency"
            value={l.currency ?? "TND"}
            onChange={(currency) => set({ currency })}
            options={[
              { id: "TND", name: "TND" },
              { id: "EUR", name: "EUR" },
              { id: "USD", name: "USD" },
            ]}
          />
        </Field>
      </div>
      <div className="grid2">
        <Field label="Next step">
          <input className="input" value={l.next_action} onChange={(e) => set({ next_action: e.target.value })} />
        </Field>
        <Field label="On">
          <input
            className="input"
            type="date"
            value={l.next_on ?? ""}
            onChange={(e) => set({ next_on: e.target.value || null })}
          />
        </Field>
      </div>
      <div className="chips">
        {[
          ["Tomorrow", 1],
          ["In 3 days", 3],
          ["Next week", 7],
          ["In a month", 30],
        ].map(([n, d]) => (
          <button type="button" key={n} className="chip" onClick={() => set({ next_on: addDays(today, d as number) })}>
            {n}
          </button>
        ))}
      </div>
      {l.stage === "lost" && (
        <Field label="Why lost">
          <input className="input" value={l.lost_reason} onChange={(e) => set({ lost_reason: e.target.value })} />
        </Field>
      )}
      <Field label="Notes">
        <textarea className="input" value={l.notes} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
      {lead && (
        <div>
          <div className="label" style={{ paddingBottom: 8, borderBottom: "1px solid var(--line)" }}>
            History
          </div>
          <div style={{ display: "flex", gap: 8, padding: "10px 0" }}>
            <input
              className="input"
              placeholder="Log a call, a message, a meeting…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <button
              type="button"
              className="btn"
              disabled={!note.trim()}
              onClick={async () => {
                await save({ log: addLog("note", note.trim()) }, false);
                setNote("");
              }}
            >
              Log
            </button>
          </div>
          {[...(l.log ?? [])].reverse().map((g, i) => (
            <div key={i} className="row" style={{ padding: "10px 0", alignItems: "flex-start" }}>
              <span className="small" style={{ minWidth: 0 }}>
                {g.text}
              </span>
              <span className="label" style={{ whiteSpace: "nowrap" }}>
                {new Date(g.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} · {g.kind}
              </span>
            </div>
          ))}
        </div>
      )}
      {err && <p className="err">{err}</p>}
    </Sheet>
  );
}

/** Pick a message, it fills in their name, send it on the channel they use; it's logged. */
function Composer({ l, onSent }: { l: Lead; onSent: (text: string, channel: string) => void }) {
  const templates = useTemplates().data ?? [];
  const [tid, setTid] = useState("");
  const t = templates.find((x) => x.id === tid) ?? templates[l.stage === "new" ? 0 : 1];
  const [text, setText] = useState<string | null>(null);
  const body = text ?? (t ? fill(t.body, { name: l.name, company: l.company }) : "");
  const wa = waNumber(l.phone);
  const ig = l.instagram.replace(/^@/, "");
  const send = (channel: string, url: string) => {
    window.open(url, "_blank", "noopener");
    onSent(body, channel);
  };
  return (
    <div className="card soft" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
        <span className="label violet">Message</span>
        <select
          className="input"
          style={{ minHeight: 34, width: "auto", padding: "4px 8px" }}
          value={t?.id ?? ""}
          onChange={(e) => {
            setTid(e.target.value);
            setText(null);
          }}
          aria-label="Template"
        >
          {templates.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </div>
      <textarea
        className="input"
        value={body}
        onChange={(e) => setText(e.target.value)}
        style={{ minHeight: 100 }}
        aria-label="Message"
      />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {wa && (
          <button
            type="button"
            className="btn small dark"
            onClick={() => send("whatsapp", `https://wa.me/${wa}?text=${encodeURIComponent(body)}`)}
          >
            WhatsApp
          </button>
        )}
        {l.email && (
          <button
            type="button"
            className="btn small"
            onClick={() => send("email", `mailto:${l.email}?body=${encodeURIComponent(body)}`)}
          >
            Email
          </button>
        )}
        {ig && (
          <button
            type="button"
            className="btn small"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(body);
              } catch {
                /* no clipboard */
              }
              send("instagram", `https://ig.me/m/${ig}`);
            }}
          >
            Instagram (copied)
          </button>
        )}
        {!wa && !l.email && !ig && <span className="small">Add a phone, email or Instagram to send from here.</span>}
      </div>
    </div>
  );
}

/** Go through everyone due, one at a time. */
export function OutreachSession() {
  const leads = useLeads().data;
  const today = iso(new Date());
  const [doneIds, setDoneIds] = useState<string[]>([]);
  const queue = useMemo(
    () => dueLeads(leads ?? [], today).filter((l) => !doneIds.includes(l.id)),
    [leads, today, doneIds],
  );
  const cur = queue[0];
  return (
    <>
      <div className="head">
        <div className="t">
          <Link to="/leads" className="label">
            ← Leads
          </Link>
          <h1 className="big">Outreach</h1>
          <p className="lede">
            {cur ? `${queue.length} to go. Send, then the next one opens.` : "Everyone's had their message. Nice."}
          </p>
        </div>
      </div>
      {cur && (
        <>
          <div className="row">
            <div className="r-main">
              <div className="r-title">{cur.company || cur.name}</div>
              <div className="r-sub">
                {cur.next_action || "Reach out"} · {cur.source}
              </div>
            </div>
            <button type="button" className="btn small" onClick={() => setDoneIds([...doneIds, cur.id])}>
              Skip
            </button>
          </div>
          <LeadSheet key={cur.id} lead={cur} onClose={() => setDoneIds((d) => [...d, cur.id])} />
        </>
      )}
    </>
  );
}

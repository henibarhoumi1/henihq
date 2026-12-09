import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Field, Seg, Sheet } from "@/components/Sheet";
import { useContacts } from "@/lib/api";
import { must, supabase } from "@/lib/supabase";
import { PHASES, PKINDS, progress, startingChecklist, type PKind, type Production } from "./production";

export const useProductions = () =>
  useQuery({
    queryKey: ["productions"],
    queryFn: async () =>
      (
        must(
          await supabase
            .from("productions")
            .select("*")
            .order("shoot_on", { ascending: true, nullsFirst: false })
            .limit(500),
        ) as Production[]
      ).map((p) => ({
        ...p,
        fee: p.fee == null ? null : Number(p.fee),
        budget: p.budget == null ? null : Number(p.budget),
      })),
  });

const when = (d: string | null) =>
  d ? new Date(d + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";

export function ProductionsPage() {
  const list = useProductions().data ?? [];
  const contacts = useContacts().data ?? [];
  const [adding, setAdding] = useState(false);
  const live = list.filter((p) => p.phase !== "delivered");
  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Work</div>
          <h1 className="big">Productions</h1>
          <p className="lede">Reels, films, shoots and campaigns, from the first idea to delivery.</p>
        </div>
        <button type="button" className="btn dark" onClick={() => setAdding(true)}>
          New production
        </button>
      </div>
      <div className="board-cols">
        {PHASES.map((ph) => {
          const col = list.filter((p) => p.phase === ph.id);
          return (
            <div key={ph.id} style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  paddingBottom: 8,
                  borderBottom: "1px solid var(--line)",
                }}
              >
                <b>{ph.name}</b>
                <span className="label">{col.length}</span>
              </div>
              {col.slice(0, ph.id === "delivered" ? 8 : 40).map((p) => {
                const pr = progress(p.checklist);
                const client = contacts.find((c) => c.id === p.contact_id);
                return (
                  <Link
                    key={p.id}
                    to={`/productions/${p.id}`}
                    className="card"
                    style={{ display: "flex", flexDirection: "column", gap: 6, padding: 12 }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <b style={{ fontSize: 14 }}>{p.title}</b>
                      <span className="label">{PKINDS.find((k) => k.id === p.kind)?.name}</span>
                    </div>
                    {client && <span className="small">{client.company || client.name}</span>}
                    <span className="small">
                      {p.shoot_on
                        ? `Shoot ${when(p.shoot_on)}`
                        : p.deliver_on
                          ? `Deliver ${when(p.deliver_on)}`
                          : "No dates yet"}
                    </span>
                    {pr.total > 0 && (
                      <div className="bar" aria-label={`${pr.done} of ${pr.total} done`}>
                        <i style={{ width: `${(pr.done / pr.total) * 100}%` }} />
                      </div>
                    )}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </div>
      {list.length === 0 && <p className="empty">Nothing in production. Start one from a won lead or here.</p>}
      {live.length > 0 && <p className="small">{live.length} in progress.</p>}
      {adding && <NewProduction onClose={() => setAdding(false)} />}
    </>
  );
}

function NewProduction({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const contacts = useContacts().data ?? [];
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<PKind>("video");
  const [contact, setContact] = useState("");
  async function submit() {
    const r = must(
      await supabase
        .from("productions")
        .insert({
          title: title.trim(),
          kind,
          contact_id: contact || null,
          checklist: startingChecklist(kind),
          phase: "pre",
        })
        .select("id")
        .single(),
    ) as { id: string };
    nav(`/productions/${r.id}`);
  }
  return (
    <Sheet
      title="New production"
      onClose={onClose}
      foot={
        <button type="button" className="btn dark" disabled={!title.trim()} onClick={submit}>
          Create
        </button>
      }
    >
      <Field label="Name">
        <input
          className="input"
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Atlas spring campaign"
        />
      </Field>
      <div style={{ overflowX: "auto" }}>
        <Seg label="Kind" value={kind} onChange={setKind} options={PKINDS} />
      </div>
      <Field label="Client">
        <select className="input" value={contact} onChange={(e) => setContact(e.target.value)}>
          <option value="">— Personal project</option>
          {contacts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.company ? `${c.company} · ${c.name}` : c.name}
            </option>
          ))}
        </select>
      </Field>
      <p className="small">
        It starts with a checklist for its kind: pre-production, the shoot, post. Change it freely.
      </p>
    </Sheet>
  );
}

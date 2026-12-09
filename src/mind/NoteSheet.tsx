import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { open as openSealed, seal } from "@/vault/crypto";
import { useVault, vaultKey } from "@/vault/session";
import { Confirm, Field, Seg, Sheet } from "@/components/Sheet";
import { useContacts } from "@/lib/api";
import { useNoteActions } from "./api";
import { KINDS, tagsIn, type Kind, type Note } from "./model";

/** Write or change one note. #tags in the text become tags. */
export function NoteSheet({
  note,
  kind = "idea",
  onClose,
  onSaved,
}: {
  note: Note | null;
  kind?: Kind;
  onClose: () => void;
  onSaved?: (n: Note) => void;
}) {
  const act = useNoteActions();
  const contacts = useContacts().data ?? [];
  const [n, setN] = useState<Partial<Note>>(
    note ?? {
      kind,
      title: "",
      body: "",
      tags: [],
      people: [],
      status: kind === "goal" ? "active" : kind === "decision" ? "open" : "",
    },
  );
  const [err, setErr] = useState("");
  const vault = useVault();
  const [newId] = useState(() => crypto.randomUUID());
  // A sealed note opens only while the Vault is open.
  const [ready, setReady] = useState(!note?.sealed);
  useEffect(() => {
    if (!note?.sealed || ready) return;
    const k = vaultKey();
    if (!k) return;
    openSealed(k, note.body, note.id)
      .then((body) => {
        setN((x) => ({ ...x, body }));
        setReady(true);
      })
      .catch(() => setErr("This note can't be opened with this passphrase."));
  }, [note, ready, vault.open]);
  const set = (p: Partial<Note>) => setN({ ...n, ...p });
  async function submit() {
    if (!n.title?.trim() && !n.body?.trim()) return setErr("Write something first.");
    const tags = [...new Set([...(n.tags ?? []), ...tagsIn(n.sealed ? `${n.title}` : `${n.title} ${n.body}`)])];
    const id = note?.id ?? newId;
    let body = n.body ?? "";
    if (n.sealed) {
      const k = vaultKey();
      if (!k) return setErr("Open the Vault first: sealed notes are locked with your passphrase.");
      body = await seal(k, body, id);
    }
    try {
      const r = await act.save({ ...n, id, tags, body }, !note);
      onSaved?.(r);
      onClose();
    } catch (x) {
      setErr((x as Error).message);
    }
  }
  if (note?.sealed && !ready)
    return (
      <Sheet title="Sealed note" onClose={onClose}>
        <p>This note is locked with your Vault passphrase.</p>
        <Link className="btn dark" to="/vault" onClick={onClose}>
          Open the Vault
        </Link>
        {err && <p className="err">{err}</p>}
      </Sheet>
    );
  const k = n.kind as Kind;
  return (
    <Sheet
      title={note ? (KINDS.find((x) => x.id === k)?.one ?? "Note") : "Capture"}
      onClose={onClose}
      foot={
        <>
          {note && (
            <Confirm
              onConfirm={async () => {
                await act.remove(note.id);
                onClose();
              }}
            />
          )}
          <button type="button" className="btn dark" onClick={submit}>
            Save
          </button>
        </>
      }
    >
      <div style={{ overflowX: "auto" }}>
        <Seg
          label="Kind"
          value={k}
          onChange={(kind) => set({ kind, status: kind === "goal" ? "active" : kind === "decision" ? "open" : "" })}
          options={KINDS.map((x) => ({ id: x.id, name: x.one }))}
        />
      </div>
      <input
        className="input"
        style={{ fontSize: 20, fontWeight: 700 }}
        placeholder={
          k === "decision" ? "What are you deciding?" : k === "dream" ? "What was it?" : "A title (optional)"
        }
        value={n.title}
        onChange={(e) => set({ title: e.target.value })}
        aria-label="Title"
        autoFocus
      />
      <textarea
        className="input"
        style={{ minHeight: 180, fontSize: 16, lineHeight: 1.55 }}
        value={n.body}
        onChange={(e) => set({ body: e.target.value })}
        aria-label="Note"
        placeholder={
          k === "decision"
            ? "The options. What you chose and why. What you expect to happen."
            : "Dump it here. #tags work."
        }
      />
      {k === "decision" && (
        <>
          <div className="grid2">
            <Field label="Look back on">
              <input
                className="input"
                type="date"
                value={n.review_on ?? ""}
                onChange={(e) => set({ review_on: e.target.value || null })}
              />
            </Field>
            <Field label="Status">
              <Seg
                label="Status"
                value={(n.status || "open") as "open" | "reviewed"}
                onChange={(status) => set({ status })}
                options={[
                  { id: "open", name: "Open" },
                  { id: "reviewed", name: "Looked back" },
                ]}
              />
            </Field>
          </div>
          {(n.status === "reviewed" || (n.review_on && n.review_on <= new Date().toLocaleDateString("en-CA"))) && (
            <>
              <Field label="What actually happened">
                <textarea className="input" value={n.outcome} onChange={(e) => set({ outcome: e.target.value })} />
              </Field>
              <Field label="How good was the call?">
                <div style={{ display: "flex", gap: 8 }}>
                  {[1, 2, 3, 4, 5].map((g) => (
                    <button
                      key={g}
                      type="button"
                      className={"chip" + (n.grade === g ? " on" : "")}
                      onClick={() => set({ grade: g })}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </Field>
            </>
          )}
        </>
      )}
      {k === "goal" && (
        <Field label="Status">
          <Seg
            label="Status"
            value={(n.status || "active") as "active" | "done" | "dropped"}
            onChange={(status) => set({ status })}
            options={[
              { id: "active", name: "Active" },
              { id: "done", name: "Done" },
              { id: "dropped", name: "Let go" },
            ]}
          />
        </Field>
      )}
      <Field label="People in it">
        <select
          className="input"
          value=""
          onChange={(e) => e.target.value && set({ people: [...new Set([...(n.people ?? []), e.target.value])] })}
        >
          <option value="">Add someone…</option>
          {contacts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      {(n.people?.length ?? 0) > 0 && (
        <div className="chips">
          {n.people!.map((p) => (
            <button
              type="button"
              key={p}
              className="chip on"
              onClick={() => set({ people: n.people!.filter((x) => x !== p) })}
            >
              {contacts.find((c) => c.id === p)?.name ?? "?"} ×
            </button>
          ))}
        </div>
      )}
      {(n.tags?.length ?? 0) > 0 && (
        <div className="chips">
          {n.tags!.map((t) => (
            <button
              type="button"
              key={t}
              className="chip"
              onClick={() => set({ tags: n.tags!.filter((x) => x !== t) })}
            >
              #{t} ×
            </button>
          ))}
        </div>
      )}
      <label style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 14 }}>
        <input type="checkbox" checked={!!n.pinned} onChange={(e) => set({ pinned: e.target.checked })} /> Pin it
      </label>
      {vault.exists && (
        <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 14 }}>
          <input
            type="checkbox"
            checked={!!n.sealed}
            disabled={!vault.open}
            onChange={(e) => set({ sealed: e.target.checked })}
            style={{ marginTop: 3 }}
          />
          <span>
            Seal it: only your Vault passphrase opens the text.{" "}
            {vault.open ? (
              "Keep the title neutral; it stays readable."
            ) : (
              <Link to="/vault" onClick={onClose} style={{ textDecoration: "underline" }}>
                Open the Vault
              </Link>
            )}
            <br />
            <span className="small">Sealed notes don't get link suggestions.</span>
          </span>
        </label>
      )}
      {err && <p className="err">{err}</p>}
    </Sheet>
  );
}

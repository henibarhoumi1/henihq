import { toast } from "@/components/Toast";
import { enqueue } from "@/lib/queue";
import { useState } from "react";
import { Confirm, Field, Seg, Sheet } from "@/components/Sheet";
import { useAccounts, useCategories, useContacts, useRemove, useSave, useSettings } from "@/lib/api";
import { HATS, iso, rateOf, type Entry, type Hat } from "@/lib/money";
import { supabase } from "@/lib/supabase";

const METHODS = [
  ["", "—"],
  ["transfer", "Bank transfer"],
  ["cash", "Cash"],
  ["card", "Card"],
  ["wafacash", "Wafacash"],
  ["d17", "D17"],
  ["flouci", "Flouci"],
  ["konnect", "Konnect"],
  ["western_union", "Western Union"],
  ["paypal", "PayPal"],
  ["cheque", "Cheque"],
  ["other", "Other"],
];

/** Add or change one entry: in, out or a move between accounts. Planned or done. Receipt photos. */
export function EntrySheet({
  entry,
  kind: startKind = "out",
  account: startAccount,
  planned = false,
  onClose,
}: {
  entry?: Entry | null;
  kind?: Entry["kind"];
  account?: string;
  planned?: boolean;
  onClose: () => void;
}) {
  const accounts = useAccounts().data ?? [];
  const cats = useCategories().data ?? [];
  const contacts = useContacts().data ?? [];
  const fx = useSettings().data?.fx ?? {};
  const save = useSave("entries");
  const remove = useRemove("entries");
  const [e, setE] = useState<Partial<Entry>>(
    entry ?? {
      kind: startKind,
      status: planned ? "planned" : "done",
      due_on: planned ? iso(new Date(Date.now() + 7 * 864e5)) : null,
      title: startKind === "transfer" ? "Transfer" : "",
      amount: 0,
      currency: (accounts.find((a) => a.id === startAccount) ?? accounts[0])?.currency ?? "TND",
      account_id: startAccount ?? accounts[0]?.id ?? null,
      hat: startKind === "in" ? "freelance" : "personal",
      done_on: planned ? null : iso(new Date()),
      method: "",
      note: "",
      receipts: [],
    },
  );
  const [files, setFiles] = useState<File[]>([]);
  const [err, setErr] = useState("");
  const set = (p: Partial<Entry>) => setE((x) => ({ ...x, ...p }));
  const acc = accounts.find((a) => a.id === e.account_id);
  const kindCats = cats.filter((c) => c.kind === (e.kind === "in" ? "in" : "out"));

  async function submit() {
    setErr("");
    if (!e.title?.trim()) return setErr("Give it a name.");
    if (!(Number(e.amount) > 0)) return setErr("Add the amount.");
    const currency = acc?.currency ?? e.currency ?? "TND";
    const receipts = [...(e.receipts ?? [])];
    for (const f of files) {
      const path = `${new Date().getFullYear()}/${crypto.randomUUID()}-${f.name.replace(/[^\w.-]/g, "_")}`;
      const up = await supabase.storage.from("receipts").upload(path, f);
      if (up.error) return setErr(up.error.message);
      receipts.push(path);
    }
    const row: Record<string, unknown> = {
      id: e.id,
      kind: e.kind,
      status: e.status,
      title: e.title.trim(),
      amount: Number(e.amount),
      currency,
      rate_to_tnd: entry?.currency === currency && entry?.rate_to_tnd ? entry.rate_to_tnd : rateOf(currency, fx),
      account_id: e.account_id || null,
      to_account_id: e.kind === "transfer" ? e.to_account_id || null : null,
      to_amount: e.kind === "transfer" && e.to_amount ? Number(e.to_amount) : null,
      category_id: e.kind === "transfer" ? null : e.category_id || null,
      hat: e.hat,
      contact_id: e.contact_id || null,
      method: e.method ?? "",
      note: e.note ?? "",
      receipts,
      done_on: e.status === "done" ? e.done_on || iso(new Date()) : null,
      due_on: e.status === "planned" ? e.due_on || iso(new Date()) : (e.due_on ?? null),
    };
    // No signal: a new expense or income is kept on the phone and sent when you're back. Edits wait for a connection.
    if (!navigator.onLine && !entry?.id && e.kind !== "transfer" && files.length === 0) {
      enqueue({ table: "entries", mode: "upsert", row: { ...row, id: crypto.randomUUID() } });
      toast("Saved on the phone. It goes to Money when you're back online.");
      onClose();
      return;
    }
    if (!row.id) delete row.id;
    try {
      await save.mutateAsync(row);
      onClose();
    } catch (x) {
      setErr((x as Error).message);
    }
  }

  const to = accounts.find((a) => a.id === e.to_account_id);
  return (
    <Sheet
      title={
        entry
          ? "Entry"
          : e.kind === "in"
            ? "Money in"
            : e.kind === "transfer"
              ? "Transfer between accounts"
              : "Money out"
      }
      onClose={onClose}
      foot={
        <>
          {entry && (
            <Confirm
              onConfirm={async () => {
                if (entry.receipts.length) await supabase.storage.from("receipts").remove(entry.receipts);
                await remove.mutateAsync(entry.id);
                onClose();
              }}
            />
          )}
          <button type="button" className="btn dark" onClick={submit} disabled={save.isPending}>
            Save
          </button>
        </>
      }
    >
      <Seg
        label="Kind"
        value={e.kind as Entry["kind"]}
        onChange={(k) => set({ kind: k, hat: k === "in" ? "freelance" : e.hat })}
        options={[
          { id: "out", name: "Out" },
          { id: "in", name: "In" },
          { id: "transfer", name: "Transfer" },
        ]}
      />
      <Field label="What">
        <input
          className="input"
          value={e.title}
          onChange={(x) => set({ title: x.target.value })}
          placeholder={e.kind === "in" ? "Atlas Studio · deposit" : "Groceries"}
          autoFocus
        />
      </Field>
      <div className="grid2">
        <Field label={`Amount (${acc?.currency ?? "TND"})`}>
          <input
            className="input num"
            inputMode="decimal"
            value={e.amount || ""}
            onChange={(x) => set({ amount: Number(x.target.value.replace(",", ".")) || 0 })}
          />
        </Field>
        <Field label={e.kind === "transfer" ? "From" : "Account"}>
          <select
            className="input"
            value={e.account_id ?? ""}
            onChange={(x) => set({ account_id: x.target.value || null })}
          >
            <option value="">—</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.currency}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {e.kind === "transfer" ? (
        <div className="grid2">
          <Field label="To">
            <select
              className="input"
              value={e.to_account_id ?? ""}
              onChange={(x) => set({ to_account_id: x.target.value || null })}
            >
              <option value="">—</option>
              {accounts
                .filter((a) => a.id !== e.account_id)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {a.currency}
                  </option>
                ))}
            </select>
          </Field>
          {to && acc && to.currency !== acc.currency && (
            <Field label={`Arrived (${to.currency})`}>
              <input
                className="input num"
                inputMode="decimal"
                value={e.to_amount || ""}
                onChange={(x) => set({ to_amount: Number(x.target.value.replace(",", ".")) || null })}
              />
            </Field>
          )}
        </div>
      ) : (
        <>
          <div className="grid2">
            <Field label="Category">
              <select
                className="input"
                value={e.category_id ?? ""}
                onChange={(x) => set({ category_id: x.target.value || null })}
              >
                <option value="">—</option>
                {kindCats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Hat">
              <select className="input" value={e.hat} onChange={(x) => set({ hat: x.target.value as Hat })}>
                {HATS.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="With">
            <select
              className="input"
              value={e.contact_id ?? ""}
              onChange={(x) => set({ contact_id: x.target.value || null })}
            >
              <option value="">—</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.company ? `${c.company} · ${c.name}` : c.name}
                </option>
              ))}
            </select>
          </Field>
        </>
      )}
      <div className="grid2">
        <Field label="Status">
          <Seg
            label="Status"
            value={e.status as Entry["status"]}
            onChange={(s) => set({ status: s })}
            options={[
              { id: "done", name: "Done" },
              { id: "planned", name: "Planned" },
            ]}
          />
        </Field>
        {e.status === "done" ? (
          <Field label="Date">
            <input
              className="input"
              type="date"
              value={e.done_on ?? ""}
              onChange={(x) => set({ done_on: x.target.value })}
            />
          </Field>
        ) : (
          <Field label="Due">
            <input
              className="input"
              type="date"
              value={e.due_on ?? ""}
              onChange={(x) => set({ due_on: x.target.value })}
            />
          </Field>
        )}
      </div>
      <Field label="How">
        <select className="input" value={e.method ?? ""} onChange={(x) => set({ method: x.target.value })}>
          {METHODS.map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Receipt">
        <input
          className="input"
          type="file"
          accept="image/*,application/pdf"
          capture="environment"
          multiple
          onChange={(x) => setFiles(Array.from(x.target.files ?? []))}
        />
      </Field>
      {(e.receipts?.length ?? 0) > 0 && (
        <div className="small">
          {e.receipts!.length} receipt(s) saved · <Receipts paths={e.receipts!} />
        </div>
      )}
      <Field label="Note">
        <textarea className="input" value={e.note} onChange={(x) => set({ note: x.target.value })} />
      </Field>
      {err && (
        <p className="err" role="alert">
          {err}
        </p>
      )}
    </Sheet>
  );
}

function Receipts({ paths }: { paths: string[] }) {
  async function open(p: string) {
    const { data } = await supabase.storage.from("receipts").createSignedUrl(p, 120);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
  }
  return (
    <>
      {paths.map((p, i) => (
        <button key={p} type="button" className="btn small" style={{ marginLeft: 6 }} onClick={() => open(p)}>
          Open {i + 1}
        </button>
      ))}
    </>
  );
}

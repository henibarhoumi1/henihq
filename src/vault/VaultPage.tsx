import { useState, type FormEvent } from "react";
import { Field } from "@/components/Sheet";
import { must, supabase } from "@/lib/supabase";
import { generate, seal, strength } from "./crypto";
import { createVault, lockMinutes, unlock, useVault, vaultKey } from "./session";
import { Items } from "./items";

export interface Item {
  kind: "login" | "note" | "card" | "wifi" | "id" | "key";
  name: string;
  site: string;
  username: string;
  password: string;
  notes: string;
  fields?: Record<string, string>;
  favorite?: boolean;
}

export interface Row {
  id: string;
  item: Item;
  updated_at: string;
}

export function VaultPage() {
  const v = useVault();
  if (v.exists === null) return <p className="label">Opening…</p>;
  if (!v.exists) return <Setup />;
  if (!v.open) return <Unlock />;
  return <Items />;
}

export function Head({ children }: { children?: React.ReactNode }) {
  return (
    <div className="head">
      <div className="t">
        <div className="label">Private</div>
        <h1 className="big">Vault</h1>
      </div>
      {children}
    </div>
  );
}

function Setup() {
  const [p, setP] = useState("");
  const [q, setQ] = useState("");
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const s = strength(p);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr("");
    if (!s.ok) return setErr("Pick a longer passphrase: five or more words is easiest to remember.");
    if (p !== q) return setErr("The two don't match.");
    setBusy(true);
    try {
      await createVault(p);
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  }
  return (
    <>
      <Head />
      <form onSubmit={submit} style={{ maxWidth: 520, display: "flex", flexDirection: "column", gap: 16 }}>
        <p className="lede">
          Choose a passphrase. It turns into the key that locks everything in here, on this device. HQ never sees it and
          never stores it.
        </p>
        <div className="card soft">
          <b>If you forget it, nothing in the Vault can be opened again.</b> Not by HQ, not by Supabase, not by anyone.
          Write it on paper and keep it somewhere safe.
        </div>
        <Field label="Passphrase">
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            value={p}
            onChange={(e) => setP(e.target.value)}
            autoFocus
          />
        </Field>
        {p && (
          <span className="small" style={{ color: s.ok ? "var(--label)" : "var(--danger)" }}>
            {s.label}
          </span>
        )}
        <button
          type="button"
          className="btn small"
          style={{ alignSelf: "flex-start" }}
          onClick={() => {
            const g = generate("words");
            setP(g);
            setQ("");
          }}
        >
          Suggest one
        </button>
        {p && !q && /-/.test(p) && (
          <p className="small">
            Suggested: <b style={{ fontFamily: "var(--mono)" }}>{p}</b> — write it down now.
          </p>
        )}
        <Field label="Same again">
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </Field>
        <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 14 }}>
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} style={{ marginTop: 3 }} /> I've
          written it down. I understand it can't be recovered.
        </label>
        {err && <p className="err">{err}</p>}
        <button className="btn dark" disabled={!ok || busy}>
          {busy ? "Making the key…" : "Create the vault"}
        </button>
      </form>
    </>
  );
}

function Unlock() {
  const [p, setP] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    if (!(await unlock(p))) {
      setErr("That's not it.");
      setBusy(false);
    } else setP("");
  }
  return (
    <>
      <Head />
      <form onSubmit={submit} style={{ maxWidth: 420, display: "flex", flexDirection: "column", gap: 14 }}>
        <Field label="Passphrase">
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            value={p}
            onChange={(e) => setP(e.target.value)}
            autoFocus
          />
        </Field>
        {err && (
          <p className="err" role="alert">
            {err}
          </p>
        )}
        <button className="btn dark" disabled={!p || busy}>
          {busy ? "Opening…" : "Open"}
        </button>
        <p className="small">
          Locks itself after {lockMinutes()} minute{lockMinutes() === 1 ? "" : "s"} without use, and soon after you
          leave the tab.
        </p>
      </form>
    </>
  );
}

export async function copy(text: string, say: (s: string) => void) {
  try {
    await navigator.clipboard.writeText(text);
    say("Copied. Cleared from the clipboard in 30 seconds.");
    setTimeout(() => {
      navigator.clipboard.writeText("").catch(() => {});
      say("");
    }, 30000);
  } catch {
    say("Couldn't copy here.");
  }
}

export const KINDS: { id: Item["kind"]; name: string; icon: string }[] = [
  { id: "login", name: "Logins", icon: "lock" },
  { id: "card", name: "Cards", icon: "money" },
  { id: "wifi", name: "Wi-Fi", icon: "globe" },
  { id: "id", name: "IDs", icon: "contacts" },
  { id: "key", name: "Keys & codes", icon: "bolt" },
  { id: "note", name: "Notes", icon: "journal" },
];

export const FIELDS: Record<string, { k: string; label: string; secret?: boolean; mono?: boolean }[]> = {
  card: [
    { k: "holder", label: "Name on card" },
    { k: "number", label: "Card number", secret: true, mono: true },
    { k: "expiry", label: "Expires (MM/YY)", mono: true },
    { k: "cvv", label: "Security code", secret: true, mono: true },
    { k: "pin", label: "PIN", secret: true, mono: true },
  ],
  wifi: [
    { k: "network", label: "Network name" },
    { k: "password", label: "Password", secret: true, mono: true },
  ],
  id: [
    { k: "doc", label: "Document (passport, CIN, licence)" },
    { k: "number", label: "Number", mono: true },
    { k: "issued", label: "Issued" },
    { k: "expiry", label: "Expires" },
  ],
  key: [
    { k: "service", label: "Service" },
    { k: "value", label: "Key, code or seed", secret: true, mono: true },
  ],
};

export const sub = (it: Item) =>
  it.kind === "login"
    ? it.username || it.site
    : it.kind === "card"
      ? (it.fields?.number ? `•••• ${it.fields.number.replace(/\s/g, "").slice(-4)}` : "Card") +
        (it.fields?.expiry ? ` · ${it.fields.expiry}` : "")
      : it.kind === "wifi"
        ? (it.fields?.network ?? "Wi-Fi")
        : it.kind === "id"
          ? `${it.fields?.doc ?? "ID"}${it.fields?.expiry ? ` · until ${it.fields.expiry}` : ""}`
          : it.kind === "key"
            ? (it.fields?.service ?? "Key")
            : "Private note";

export async function saveItem(id: string | null, item: Item) {
  const k = vaultKey();
  if (!k) throw new Error("The vault locked. Open it again.");
  const rid = id ?? crypto.randomUUID();
  const ciphertext = await seal(k, JSON.stringify(item), rid);
  if (id) must(await supabase.from("vault_items").update({ ciphertext }).eq("id", id));
  else must(await supabase.from("vault_items").insert({ id: rid, ciphertext }));
}

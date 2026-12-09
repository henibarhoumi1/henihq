import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Field, Seg, Sheet } from "@/components/Sheet";
import { must, supabase } from "@/lib/supabase";
import { generate, open as openSealed, seal, strength } from "./crypto";
import { changePassphrase, createVault, lock, unlock, useVault, vaultKey } from "./session";

interface Item { kind: "login" | "note"; name: string; site: string; username: string; password: string; notes: string }
interface Row { id: string; item: Item; updated_at: string }

export function VaultPage() {
  const v = useVault();
  if (v.exists === null) return <p className="label">Opening…</p>;
  if (!v.exists) return <Setup />;
  if (!v.open) return <Unlock />;
  return <Items />;
}

function Head({ children }: { children?: React.ReactNode }) {
  return <div className="head"><div className="t"><div className="label">Private</div><h1 className="big">Vault</h1></div>{children}</div>;
}

function Setup() {
  const [p, setP] = useState(""); const [q, setQ] = useState(""); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const s = strength(p);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr("");
    if (!s.ok) return setErr("Pick a longer passphrase: five or more words is easiest to remember.");
    if (p !== q) return setErr("The two don't match.");
    setBusy(true); try { await createVault(p); } catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  return (
    <>
      <Head />
      <form onSubmit={submit} style={{ maxWidth: 520, display: "flex", flexDirection: "column", gap: 16 }}>
        <p className="lede">Choose a passphrase. It turns into the key that locks everything in here, on this device. HQ never sees it and never stores it.</p>
        <div className="card soft"><b>If you forget it, nothing in the Vault can be opened again.</b> Not by HQ, not by Supabase, not by anyone. Write it on paper and keep it somewhere safe.</div>
        <Field label="Passphrase"><input className="input" type="password" autoComplete="new-password" value={p} onChange={(e) => setP(e.target.value)} autoFocus /></Field>
        {p && <span className="small" style={{ color: s.ok ? "var(--violet-ink)" : "var(--danger)" }}>{s.label}</span>}
        <button type="button" className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => { const g = generate("words"); setP(g); setQ(""); }}>Suggest one</button>
        {p && !q && /-/.test(p) && <p className="small">Suggested: <b style={{ fontFamily: "var(--mono)" }}>{p}</b> — write it down now.</p>}
        <Field label="Same again"><input className="input" type="password" autoComplete="new-password" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
        <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 14 }}><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} style={{ marginTop: 3 }} /> I've written it down. I understand it can't be recovered.</label>
        {err && <p className="err">{err}</p>}
        <button className="btn dark" disabled={!ok || busy}>{busy ? "Making the key…" : "Create the vault"}</button>
      </form>
    </>
  );
}

function Unlock() {
  const [p, setP] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    if (!(await unlock(p))) { setErr("That's not it."); setBusy(false); } else setP("");
  }
  return (
    <>
      <Head />
      <form onSubmit={submit} style={{ maxWidth: 420, display: "flex", flexDirection: "column", gap: 14 }}>
        <Field label="Passphrase"><input className="input" type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} autoFocus /></Field>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn dark" disabled={!p || busy}>{busy ? "Opening…" : "Open"}</button>
        <p className="small">Locks itself after 5 minutes without use, or a minute after you leave the tab.</p>
      </form>
    </>
  );
}

async function copy(text: string, say: (s: string) => void) {
  try {
    await navigator.clipboard.writeText(text); say("Copied. Cleared from the clipboard in 30 seconds.");
    setTimeout(() => { navigator.clipboard.writeText("").catch(() => {}); say(""); }, 30000);
  } catch { say("Couldn't copy here."); }
}

function Items() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Row | null | "new">(null);
  const [tools, setTools] = useState(false);
  const [msg, setMsg] = useState("");
  async function load() {
    const k = vaultKey(); if (!k) return;
    const data = must(await supabase.from("vault_items").select("id, ciphertext, updated_at").order("updated_at", { ascending: false })) as { id: string; ciphertext: string; updated_at: string }[];
    const out: Row[] = [];
    for (const d of data) { try { out.push({ id: d.id, updated_at: d.updated_at, item: JSON.parse(await openSealed(k, d.ciphertext, d.id)) }); } catch { /* not for this key */ } }
    setRows(out.sort((a, b) => a.item.name.localeCompare(b.item.name)));
  }
  useEffect(() => { void load(); }, []);
  const list = useMemo(() => (rows ?? []).filter((r) => !q || [r.item.name, r.item.site, r.item.username].join(" ").toLowerCase().includes(q.toLowerCase())), [rows, q]);
  return (
    <>
      <Head>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={() => setTools(true)}>Import, export, passphrase</button>
          <button type="button" className="btn" onClick={lock}>Lock</button>
          <button type="button" className="btn dark" onClick={() => setEdit("new")}>Add</button>
        </div>
      </Head>
      <input className="input" placeholder={`Search ${rows?.length ?? 0} items`} value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 360 }} aria-label="Search the vault" />
      {msg && <p className="small" role="status">{msg}</p>}
      <section>
        {rows && rows.length === 0 && <p className="empty">Empty. Add logins one by one, or import them from Bitwarden, 1Password or your browser.</p>}
        {list.map((r) => (
          <div key={r.id} className="row">
            <button type="button" onClick={() => setEdit(r)} className="r-main" style={{ border: 0, background: "none", textAlign: "left", padding: 0 }}>
              <div className="r-title">{r.item.name}</div><div className="r-sub">{r.item.kind === "note" ? "Private note" : r.item.username || r.item.site}</div>
            </button>
            {r.item.kind === "login" && (
              <div style={{ display: "flex", gap: 6 }}>
                {r.item.username && <button type="button" className="btn small" onClick={() => copy(r.item.username, setMsg)}>User</button>}
                {r.item.password && <button type="button" className="btn small dark" onClick={() => copy(r.item.password, setMsg)}>Password</button>}
              </div>
            )}
          </div>
        ))}
      </section>
      <p className="small">Encrypted on this device with your passphrase (Argon2id, AES-256-GCM). For your main email and bank, a dedicated, independently audited password manager is still the safer home.</p>
      {edit && <ItemSheet row={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={load} say={setMsg} />}
      {tools && <Tools rows={rows ?? []} onClose={() => setTools(false)} onDone={load} />}
    </>
  );
}

async function saveItem(id: string | null, item: Item) {
  const k = vaultKey(); if (!k) throw new Error("The vault locked. Open it again.");
  const rid = id ?? crypto.randomUUID();
  const ciphertext = await seal(k, JSON.stringify(item), rid);
  if (id) must(await supabase.from("vault_items").update({ ciphertext }).eq("id", id));
  else must(await supabase.from("vault_items").insert({ id: rid, ciphertext }));
}

function ItemSheet({ row, onClose, onSaved, say }: { row: Row | null; onClose: () => void; onSaved: () => void; say: (s: string) => void }) {
  const [it, setIt] = useState<Item>(row?.item ?? { kind: "login", name: "", site: "", username: "", password: generate(), notes: "" });
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const set = (p: Partial<Item>) => setIt({ ...it, ...p });
  async function submit() {
    if (!it.name.trim()) return setErr("Name it.");
    try { await saveItem(row?.id ?? null, { ...it, name: it.name.trim() }); onSaved(); onClose(); } catch (x) { setErr((x as Error).message); }
  }
  return (
    <Sheet title={row ? it.name : "Add to vault"} onClose={onClose}
      foot={<>{row && <button type="button" className="btn" onClick={async () => { must(await supabase.from("vault_items").delete().eq("id", row.id)); onSaved(); onClose(); }}>Delete</button>}<button type="button" className="btn dark" onClick={submit}>Save</button></>}>
      <Seg label="Kind" value={it.kind} onChange={(kind) => set({ kind })} options={[{ id: "login", name: "Login" }, { id: "note", name: "Private note" }]} />
      <Field label="Name"><input className="input" autoFocus={!row} value={it.name} onChange={(e) => set({ name: e.target.value })} placeholder="Instagram" /></Field>
      {it.kind === "login" && (
        <>
          <Field label="Website"><input className="input" value={it.site} onChange={(e) => set({ site: e.target.value })} placeholder="instagram.com" /></Field>
          <Field label="Username or email"><div style={{ display: "flex", gap: 8 }}><input className="input" value={it.username} onChange={(e) => set({ username: e.target.value })} autoComplete="off" /><button type="button" className="btn" onClick={() => copy(it.username, say)}>Copy</button></div></Field>
          <Field label="Password">
            <div style={{ display: "flex", gap: 8 }}>
              <input className="input num" type={show ? "text" : "password"} value={it.password} onChange={(e) => set({ password: e.target.value })} autoComplete="off" style={{ fontFamily: "var(--mono)" }} />
              <button type="button" className="btn" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
              <button type="button" className="btn" onClick={() => copy(it.password, say)}>Copy</button>
            </div>
          </Field>
          <div className="chips"><button type="button" className="chip" onClick={() => { set({ password: generate("chars", 20) }); setShow(true); }}>New password</button><button type="button" className="chip" onClick={() => { set({ password: generate("words") }); setShow(true); }}>New passphrase</button></div>
        </>
      )}
      <Field label={it.kind === "note" ? "Note" : "Notes"}><textarea className="input" style={{ minHeight: it.kind === "note" ? 220 : 88 }} value={it.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
      {err && <p className="err">{err}</p>}
    </Sheet>
  );
}

/** CSV with a header row; quotes and commas inside quotes handled. */
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []; let row: string[] = []; let cell = ""; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  if (!head) return [];
  const keys = head.map((h) => h.trim().toLowerCase());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ""])));
}

function Tools({ rows, onClose, onDone }: { rows: Row[]; onClose: () => void; onDone: () => void }) {
  const [msg, setMsg] = useState("");
  const [next, setNext] = useState(""); const [again, setAgain] = useState("");
  async function importCsv(f: File | undefined) {
    if (!f) return;
    const recs = parseCsv(await f.text());
    let n = 0;
    for (const r of recs) {
      // Bitwarden: name, login_uri, login_username, login_password, notes · 1Password / Chrome: title|name, url, username, password, notes
      const item: Item = { kind: "login", name: r.name || r.title || r.url || r.login_uri || "Imported", site: r.login_uri || r.url || r.website || "",
        username: r.login_username || r.username || r.email || "", password: r.login_password || r.password || "", notes: r.notes || r.note || "" };
      if (!item.password && !item.notes) continue;
      await saveItem(null, item); n++;
    }
    setMsg(`${n} ${n === 1 ? "item" : "items"} imported and encrypted. Delete the CSV file now: it holds your passwords in plain text.`); onDone();
  }
  function download(name: string, text: string, type: string) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); URL.revokeObjectURL(a.href);
  }
  async function backup() {
    const meta = must(await supabase.from("vault_meta").select("salt, kdf, check_value").single());
    const items = must(await supabase.from("vault_items").select("id, ciphertext"));
    download(`hq-vault-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ format: "hq-vault-v1", meta, items }, null, 1), "application/json");
    setMsg("Encrypted backup saved. It opens only with your passphrase.");
  }
  function exportCsv() {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const lines = ["folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp", ...rows.map((r) => ["", "", r.item.kind === "note" ? "note" : "login", r.item.name, r.item.notes, "", "", r.item.site, r.item.username, r.item.password, ""].map(esc).join(","))];
    download("hq-vault-bitwarden.csv", lines.join("\n"), "text/csv");
    setMsg("Saved in Bitwarden's format, readable by anyone who gets the file. Import it, then delete it.");
  }
  async function change() {
    if (!strength(next).ok) return setMsg("Pick a longer passphrase.");
    if (next !== again) return setMsg("The two don't match.");
    setMsg("Re-locking everything…"); await changePassphrase(next); setNext(""); setAgain(""); setMsg("Done. Use the new passphrase from now on.");
  }
  return (
    <Sheet title="Vault tools" onClose={onClose}>
      <div className="sec-head"><h2 className="sec">Import</h2></div>
      <p className="small">A CSV export from Bitwarden, 1Password or Chrome. Each item is encrypted here before it's saved.</p>
      <input className="input" type="file" accept=".csv,text/csv" onChange={(e) => importCsv(e.target.files?.[0])} aria-label="CSV to import" />
      <div className="sec-head"><h2 className="sec">Export</h2></div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="btn" onClick={backup}>Encrypted backup</button>
        <button type="button" className="btn" onClick={exportCsv}>Bitwarden CSV (readable)</button>
      </div>
      <div className="sec-head"><h2 className="sec">New passphrase</h2></div>
      <input className="input" type="password" autoComplete="new-password" placeholder="New passphrase" value={next} onChange={(e) => setNext(e.target.value)} aria-label="New passphrase" />
      <input className="input" type="password" autoComplete="new-password" placeholder="Same again" value={again} onChange={(e) => setAgain(e.target.value)} aria-label="Same again" />
      <button type="button" className="btn line" onClick={change} disabled={!next}>Change passphrase</button>
      {msg && <p className="small" role="status">{msg}</p>}
    </Sheet>
  );
}

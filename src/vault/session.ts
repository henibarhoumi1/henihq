// The open vault, in this tab's memory only. It locks after 5 minutes without use, after a minute in the
// background, and on sign-out or reload.
import { useEffect, useState } from "react";
import { must, supabase } from "@/lib/supabase";
import { b64, deriveKey, KDF, makeCheck, open, randomBytes, seal, unb64, verify, type Kdf } from "./crypto";

let key: CryptoKey | null = null;
let idle: number | undefined;
let hidden: number | undefined;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());

export function lock() {
  key = null;
  window.clearTimeout(idle);
  tell();
}
/** Minutes without use before the vault locks itself: 1, 5, 15 or 60. */
export function lockMinutes(): number {
  try {
    return Number(localStorage.getItem("hq.vault.minutes")) || 5;
  } catch {
    return 5;
  }
}
export function setLockMinutes(m: number) {
  try {
    localStorage.setItem("hq.vault.minutes", String(m));
  } catch {
    /* */
  }
  touch();
}
function touch() {
  if (!key) return;
  window.clearTimeout(idle);
  idle = window.setTimeout(lock, lockMinutes() * 60e3);
}

if (typeof window !== "undefined") {
  ["pointerdown", "keydown", "scroll"].forEach((e) => window.addEventListener(e, touch, { passive: true }));
  document.addEventListener("visibilitychange", () => {
    window.clearTimeout(hidden);
    if (document.hidden && key) hidden = window.setTimeout(lock, Math.min(lockMinutes(), 2) * 60e3);
  });
  supabase.auth.onAuthStateChange((e) => {
    if (e === "SIGNED_OUT") lock();
  });
}

interface Meta {
  salt: string;
  kdf: Kdf;
  check_value: string;
}
async function meta(): Promise<Meta | null> {
  const { data } = await supabase.from("vault_meta").select("salt, kdf, check_value").maybeSingle();
  return (data as Meta) ?? null;
}

export async function createVault(passphrase: string) {
  const salt = randomBytes(16);
  const k = await deriveKey(passphrase, salt, KDF);
  must(await supabase.from("vault_meta").insert({ salt: b64(salt), kdf: KDF, check_value: await makeCheck(k) }));
  key = k;
  touch();
  tell();
}

export async function unlock(passphrase: string): Promise<boolean> {
  const m = await meta();
  if (!m) return false;
  const k = await deriveKey(passphrase, unb64(m.salt), m.kdf);
  if (!(await verify(k, m.check_value))) return false;
  key = k;
  touch();
  tell();
  return true;
}

/** Re-seal everything under a new passphrase: vault items, sealed notes, sealed habits. */
export async function changePassphrase(next: string) {
  if (!key) throw new Error("locked");
  const old = key;
  const salt = randomBytes(16);
  const k = await deriveKey(next, salt, KDF);
  const items = must(await supabase.from("vault_items").select("id, ciphertext")) as {
    id: string;
    ciphertext: string;
  }[];
  const notes = must(await supabase.from("notes").select("id, body").eq("sealed", true)) as {
    id: string;
    body: string;
  }[];
  const checks = must(await supabase.from("checkins").select("day, sealed").neq("sealed", "")) as {
    day: string;
    sealed: string;
  }[];
  for (const it of items)
    must(
      await supabase
        .from("vault_items")
        .update({ ciphertext: await seal(k, await open(old, it.ciphertext, it.id), it.id) })
        .eq("id", it.id),
    );
  for (const n of notes)
    must(
      await supabase
        .from("notes")
        .update({ body: await seal(k, await open(old, n.body, n.id), n.id) })
        .eq("id", n.id),
    );
  for (const c of checks)
    must(
      await supabase
        .from("checkins")
        .update({ sealed: await seal(k, await open(old, c.sealed, "checkin:" + c.day), "checkin:" + c.day) })
        .eq("day", c.day),
    );
  must(
    await supabase
      .from("vault_meta")
      .update({ salt: b64(salt), kdf: KDF, check_value: await makeCheck(k) })
      .eq("id", true),
  );
  key = k;
  tell();
}

export function vaultKey(): CryptoKey | null {
  touch();
  return key;
}

export function useVault() {
  const [, force] = useState(0);
  const [exists, setExists] = useState<boolean | null>(null);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  }, []);
  useEffect(() => {
    meta()
      .then((m) => setExists(!!m))
      .catch(() => setExists(false));
  }, [key]);
  return { exists, open: !!key, key };
}

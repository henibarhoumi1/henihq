// The vault's lock. Your passphrase is stretched with Argon2id into a 256-bit key on this device; every
// item is sealed with AES-256-GCM under that key, with a fresh random nonce each time, and bound to its
// own id so items can't be swapped around. The key lives only in this tab's memory.
import { argon2id } from "hash-wasm";

export interface Kdf {
  alg: "argon2id";
  m: number;
  t: number;
  p: number;
}
export const KDF: Kdf = { alg: "argon2id", m: 65536, t: 3, p: 1 }; // 64 MiB, 3 passes
const CHECK = "hq-vault-v1";

const enc = new TextEncoder(),
  dec = new TextDecoder();
export const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
export const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

export async function deriveKey(passphrase: string, salt: Uint8Array, kdf: Kdf = KDF): Promise<CryptoKey> {
  const raw = await argon2id({
    password: passphrase.normalize("NFC"),
    salt,
    parallelism: kdf.p,
    iterations: kdf.t,
    memorySize: kdf.m,
    hashLength: 32,
    outputType: "binary",
  });
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/** "v1." + base64(nonce ‖ ciphertext). `bind` is authenticated but not stored (the item's id). */
export async function seal(key: CryptoKey, plain: string, bind = ""): Promise<string> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(bind) }, key, enc.encode(plain)),
  );
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return "v1." + b64(out);
}

export async function open(key: CryptoKey, sealed: string, bind = ""): Promise<string> {
  if (!sealed.startsWith("v1.")) throw new Error("not_sealed");
  const all = unb64(sealed.slice(3));
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: all.slice(0, 12), additionalData: enc.encode(bind) },
    key,
    all.slice(12),
  );
  return dec.decode(pt);
}

export async function makeCheck(key: CryptoKey) {
  return seal(key, CHECK, "check");
}
export async function verify(key: CryptoKey, check: string): Promise<boolean> {
  try {
    return (await open(key, check, "check")) === CHECK;
  } catch {
    return false;
  }
}

/** Passwords: 20 characters from a set without look-alikes, or 5 words. */
export function generate(kind: "chars" | "words" = "chars", length = 20): string {
  if (kind === "words") {
    const W =
      "amber anchor atlas basil beacon cedar cinema cobalt comet coral dawn delta desert drift ember fable falcon fern fjord flint forest garnet glacier harbor hazel indigo island jasmine juniper kestrel lagoon lantern lemon lilac lotus lunar maple marble meadow medina mint mirror nectar north oasis olive onyx orbit orchid pebble pepper pine plaza prism quartz quill raven reef river rocket saffron sahara salt sierra signal silver sonnet spruce storm summit sunset tide timber topaz tulip velvet violet willow winter zephyr".split(
        " ",
      );
    const n = new Uint32Array(5);
    crypto.getRandomValues(n);
    return Array.from(n, (x) => W[x % W.length]).join("-") + "-" + ((n[0] % 90) + 10);
  }
  const set = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?-_+=";
  const out: string[] = [];
  const buf = new Uint8Array(1);
  while (out.length < length) {
    crypto.getRandomValues(buf);
    if (buf[0] < Math.floor(256 / set.length) * set.length) out.push(set[buf[0] % set.length]);
  }
  return out.join("");
}

/** A rough strength read for a passphrase: what an attacker would have to guess. */
export function strength(p: string): { label: string; ok: boolean } {
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  const words = p
    .trim()
    .split(/[\s-]+/)
    .filter((w) => w.length >= 3).length;
  if (p.length >= 20 || words >= 5) return { label: "Strong", ok: true };
  if (p.length >= 14 && kinds >= 3) return { label: "Good", ok: true };
  if (p.length >= 12) return { label: "Too easy to guess for a vault", ok: false };
  return { label: "Too short", ok: false };
}

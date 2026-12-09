import { describe, expect, it } from "vitest";
import { deriveKey, generate, makeCheck, open, randomBytes, seal, strength, verify, type Kdf } from "./crypto";

// Light settings so the test is quick; the app uses 64 MiB.
const FAST: Kdf = { alg: "argon2id", m: 1024, t: 1, p: 1 };

describe("vault crypto", () => {
  it("opens what it sealed, only with the right key and the right item", async () => {
    const salt = randomBytes(16);
    const key = await deriveKey("correct horse battery staple", salt, FAST);
    const s = await seal(key, '{"site":"bank","password":"x"}', "item-1");
    expect(s.startsWith("v1.")).toBe(true);
    expect(await open(key, s, "item-1")).toBe('{"site":"bank","password":"x"}');
    await expect(open(key, s, "item-2")).rejects.toBeTruthy();
    const wrong = await deriveKey("correct horse battery stapler", salt, FAST);
    await expect(open(wrong, s, "item-1")).rejects.toBeTruthy();
  });
  it("never repeats a ciphertext and catches tampering", async () => {
    const key = await deriveKey("pass", randomBytes(16), FAST);
    const a = await seal(key, "same"),
      b = await seal(key, "same");
    expect(a).not.toBe(b);
    const bad = a.slice(0, -4) + (a.endsWith("A") ? "B" : "A") + a.slice(-3);
    await expect(open(key, bad)).rejects.toBeTruthy();
  });
  it("checks a passphrase without storing it", async () => {
    const salt = randomBytes(16);
    const check = await makeCheck(await deriveKey("right", salt, FAST));
    expect(await verify(await deriveKey("right", salt, FAST), check)).toBe(true);
    expect(await verify(await deriveKey("wrong", salt, FAST), check)).toBe(false);
  });
  it("makes strong passwords and judges passphrases", () => {
    const p = generate("chars", 20);
    expect(p).toHaveLength(20);
    expect(generate("chars")).not.toBe(p);
    expect(generate("words").split("-")).toHaveLength(6);
    expect(strength("short").ok).toBe(false);
    expect(strength("olive-medina-lantern-summit-reef").ok).toBe(true);
  });
});

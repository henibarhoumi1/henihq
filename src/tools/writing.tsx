import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Icon } from "@/components/Icon";
import { toast } from "@/components/Toast";
import { must, supabase } from "@/lib/supabase";
import { generate } from "@/vault/crypto";
import { store, Card } from "./ui";

// ── Words ────────────────────────────────────────────────────────────────────────────────────────
export function Scratch() {
  const [t, setT] = useState(() => store.get("scratch", ""));
  const qc = useQueryClient();
  useEffect(() => {
    const h = setTimeout(() => store.set("scratch", t), 300);
    return () => clearTimeout(h);
  }, [t]);
  async function toBrain() {
    if (!t.trim()) return;
    must(
      await supabase
        .from("notes")
        .insert({ kind: "thought", title: t.trim().split("\n")[0].slice(0, 120), body: t.trim() }),
    );
    qc.invalidateQueries({ queryKey: ["notes"] });
    setT("");
    toast("Sent to your Brain");
  }
  return (
    <Card title="Scratchpad" icon="edit">
      <textarea
        className="input"
        rows={6}
        value={t}
        onChange={(e) => setT(e.target.value)}
        placeholder="Numbers, a phone number, a thought. Kept on this device."
        aria-label="Scratchpad"
      />
      <div style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
        <button
          type="button"
          className="btn small"
          onClick={() => {
            void navigator.clipboard?.writeText(t);
            toast("Copied");
          }}
          disabled={!t}
        >
          <Icon name="copy" size={14} />
          Copy
        </button>
        <button type="button" className="btn small" onClick={toBrain} disabled={!t.trim()}>
          <Icon name="brain" size={14} />
          Send to Brain
        </button>
      </div>
    </Card>
  );
}

export function Caption() {
  const [t, setT] = useState("");
  const words = t.trim() ? t.trim().split(/\s+/).length : 0;
  const tags = (t.match(/#[\p{L}\p{N}_]+/gu) ?? []).length;
  const limits: [string, number][] = [
    ["Instagram", 2200],
    ["TikTok", 4000],
    ["X", 280],
    ["YouTube title", 100],
  ];
  return (
    <Card title="Caption counter" icon="journal">
      <textarea
        className="input"
        rows={4}
        value={t}
        onChange={(e) => setT(e.target.value)}
        placeholder="Paste a caption"
        aria-label="Caption"
      />
      <span className="small num">
        {[...t].length} characters · {words} words · {tags} hashtags{tags > 30 ? " (Instagram allows 30)" : ""}
      </span>
      <div className="chips">
        {limits.map(([n, l]) => (
          <span key={n} className={"tag" + ([...t].length > l ? " down" : "")}>
            {n} {Math.max(0, l - [...t].length)} left
          </span>
        ))}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" className="btn small" onClick={() => setT(t.toUpperCase())}>
          UPPER
        </button>
        <button type="button" className="btn small" onClick={() => setT(t.toLowerCase())}>
          lower
        </button>
        <button
          type="button"
          className="btn small"
          onClick={() => setT(t.replace(/\b\p{L}/gu, (c) => c.toUpperCase()))}
        >
          Title Case
        </button>
      </div>
    </Card>
  );
}

export function Passwords() {
  const [kind, setKind] = useState<"chars" | "words">("chars");
  const [p, setP] = useState(() => generate("chars"));
  return (
    <Card title="Password" icon="lock">
      <div className="seg" role="group" aria-label="Kind">
        {(
          [
            ["chars", "Random"],
            ["words", "Words"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            className={kind === k ? "on" : ""}
            onClick={() => {
              setKind(k);
              setP(generate(k));
            }}
          >
            {l}
          </button>
        ))}
      </div>
      <code
        style={{
          fontFamily: "var(--mono)",
          fontSize: 16,
          wordBreak: "break-all",
          padding: "12px 14px",
          borderRadius: 12,
          background: "var(--surface-2)",
        }}
      >
        {p}
      </code>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="btn small" onClick={() => setP(generate(kind))}>
          <Icon name="reset" size={14} />
          New
        </button>
        <button
          type="button"
          className="btn small dark"
          onClick={() => {
            void navigator.clipboard?.writeText(p);
            toast("Copied");
          }}
        >
          <Icon name="copy" size={14} />
          Copy
        </button>
      </div>
    </Card>
  );
}

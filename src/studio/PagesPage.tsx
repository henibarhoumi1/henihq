import { Empty } from "@/components/Empty";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Confirm, Sheet } from "@/components/Sheet";
import { must, supabase } from "@/lib/supabase";
import { plain, TEMPLATES, type Block } from "./blocks";
import { PageEditor, PageView } from "./PageEditor";

interface PageRow {
  id: string;
  title: string;
  blocks: Block[];
  template: string;
  pinned: boolean;
  share_token: string | null;
  share_mode: "off" | "view";
  updated_at: string;
}

export const usePages = () =>
  useQuery({
    queryKey: ["pages"],
    queryFn: async () =>
      must(
        await supabase
          .from("pages")
          .select("id, title, blocks, template, pinned, share_token, share_mode, updated_at")
          .order("pinned", { ascending: false })
          .order("updated_at", { ascending: false })
          .limit(500),
      ) as PageRow[],
  });

export async function createPage(template: keyof typeof TEMPLATES = "blank", title?: string): Promise<string> {
  const t = TEMPLATES[template];
  const r = must(
    await supabase
      .from("pages")
      .insert({ title: title ?? t.title, blocks: t.blocks, template })
      .select("id")
      .single(),
  ) as { id: string };
  return r.id;
}

export function PagesPage() {
  const pages = usePages().data ?? [];
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const list = pages.filter((p) => !q || (p.title + " " + plain(p.blocks)).toLowerCase().includes(q.toLowerCase()));
  const make = async (t: keyof typeof TEMPLATES) => nav(`/pages/${await createPage(t)}`);
  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Studio</div>
          <h1 className="big">Pages</h1>
          <p className="lede">Notes, briefs, treatments, anything you write.</p>
        </div>
        <button type="button" className="btn dark" onClick={() => make("blank")}>
          New page
        </button>
      </div>
      <div className="chips">
        {(["brief", "treatment", "meeting", "callsheet"] as const).map((t) => (
          <button key={t} type="button" className="chip" onClick={() => make(t)}>
            + {TEMPLATES[t].title}
          </button>
        ))}
        <input
          className="input"
          placeholder="Search pages"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ maxWidth: 240, marginLeft: "auto", minHeight: 36 }}
          aria-label="Search pages"
        />
      </div>
      <section className="layout-list">
        {list.length === 0 && (
          <Empty icon="pages" title="No pages yet">
            Briefs, treatments, meeting notes, call sheets. Pick a template above or start blank.
          </Empty>
        )}
        {list.map((p) => (
          <Link key={p.id} to={`/pages/${p.id}`} className="row">
            <div className="r-main">
              <div className="r-title">{p.title || "Untitled"}</div>
              <div className="r-sub">{plain(p.blocks).slice(0, 110) || "Empty"}</div>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {p.share_mode !== "off" && <span className="tag">SHARED</span>}
              {p.pinned && <span className="label">PINNED</span>}
              <span className="label">
                {new Date(p.updated_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
              </span>
            </div>
          </Link>
        ))}
      </section>
    </>
  );
}

export function PageScreen() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [p, setP] = useState<PageRow | null>(null);
  const [status, setStatus] = useState("");
  const [sharing, setSharing] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    (async () => setP(must(await supabase.from("pages").select("*").eq("id", id!).single()) as PageRow))();
  }, [id]);

  function change(next: Partial<PageRow>) {
    if (!p) return;
    const np = { ...p, ...next };
    setP(np);
    setStatus("Saving…");
    if (timer.current) clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      const { error } = await supabase
        .from("pages")
        .update({ title: np.title, blocks: np.blocks, pinned: np.pinned })
        .eq("id", np.id);
      setStatus(error ? "Not saved: " + error.message : "Saved");
      qc.invalidateQueries({ queryKey: ["pages"] });
    }, 700);
  }

  if (!p) return <p className="label">Opening…</p>;
  return (
    <div style={{ maxWidth: 780, width: "100%", margin: "0 auto", display: "flex", flexDirection: "column", gap: 20 }}>
      <div
        className="no-print"
        style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}
      >
        <Link to="/pages" className="label">
          ← Pages
        </Link>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span className="small" role="status" style={{ color: "var(--label)" }}>
            {status}
          </span>
          <button
            type="button"
            className="btn small"
            onClick={() => change({ pinned: !p.pinned })}
            aria-pressed={p.pinned}
          >
            {p.pinned ? "Pinned" : "Pin"}
          </button>
          <button type="button" className="btn small" onClick={() => window.print()}>
            PDF
          </button>
          <button type="button" className="btn small line" onClick={() => setSharing(true)}>
            {p.share_mode === "view" ? "Shared" : "Share"}
          </button>
          <Confirm
            className="btn small"
            onConfirm={async () => {
              must(await supabase.from("pages").delete().eq("id", p.id));
              qc.invalidateQueries({ queryKey: ["pages"] });
              nav("/pages");
            }}
          />
        </div>
      </div>
      <textarea
        value={p.title}
        onChange={(e) => change({ title: e.target.value })}
        placeholder="Untitled"
        rows={1}
        aria-label="Page title"
        style={
          {
            border: 0,
            outline: "none",
            resize: "none",
            fontSize: "var(--t-title)",
            fontWeight: 700,
            letterSpacing: "-0.035em",
            lineHeight: 1.05,
            fontFamily: "var(--sans)",
            padding: "0 0 0 34px",
            background: "none",
            fieldSizing: "content",
          } as React.CSSProperties
        }
      />
      <PageEditor
        blocks={p.blocks.length ? p.blocks : TEMPLATES.blank.blocks}
        onChange={(blocks) => change({ blocks })}
      />
      {sharing && (
        <ShareSheet
          kind="page"
          id={p.id}
          mode={p.share_mode}
          token={p.share_token}
          path="/p/"
          modes={["off", "view"]}
          onClose={() => setSharing(false)}
          onChange={(mode, token) => setP({ ...p, share_mode: mode as "off" | "view", share_token: token })}
        />
      )}
    </div>
  );
}

export function ShareSheet({
  kind,
  id,
  mode,
  token,
  path,
  modes,
  onClose,
  onChange,
}: {
  kind: "page" | "board";
  id: string;
  mode: string;
  token: string | null;
  path: string;
  modes: string[];
  onClose: () => void;
  onChange: (mode: string, token: string | null) => void;
}) {
  const [msg, setMsg] = useState("");
  const [days, setDays] = useState(30);
  const link = token && mode !== "off" ? `${location.origin}${path}${token}` : "";
  async function set(m: string, d = days) {
    const t = must(await supabase.rpc("share_link", { p_kind: kind, p_id: id, p_mode: m, p_days: d })) as string | null;
    onChange(m, t);
    if (m !== "off" && t) {
      try {
        await navigator.clipboard.writeText(`${location.origin}${path}${t}`);
        setMsg("Link copied.");
      } catch {
        setMsg("");
      }
    } else setMsg("Link turned off. Anyone who had it can't open it any more.");
  }
  const names: Record<string, string> = {
    off: "Private",
    view: "Anyone with the link can view",
    edit: "Anyone with the link can view and draw",
  };
  return (
    <Sheet title="Share" onClose={onClose}>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {modes.map((m) => (
          <button key={m} type="button" className="row click" onClick={() => set(m)} aria-pressed={mode === m}>
            <span className="r-title" style={{ fontWeight: mode === m ? 700 : 400 }}>
              {names[m]}
            </span>
            {mode === m && <span className="tag">ON</span>}
          </button>
        ))}
      </div>
      {mode !== "off" && (
        <label className="field">
          <span>The link works for</span>
          <select
            className="input"
            value={days}
            onChange={(e) => {
              const d = Number(e.target.value);
              setDays(d);
              void set(mode, d);
            }}
          >
            <option value={7}>7 days</option>
            <option value={30}>30 days</option>
            <option value={90}>90 days</option>
            <option value={0}>Until I turn it off</option>
          </select>
        </label>
      )}
      {link && (
        <div style={{ display: "flex", gap: 8 }}>
          <input className="input" readOnly value={link} aria-label="Link" onFocus={(e) => e.target.select()} />
          <button
            type="button"
            className="btn"
            onClick={() => navigator.clipboard.writeText(link).then(() => setMsg("Link copied."))}
          >
            Copy
          </button>
        </div>
      )}
      {msg && (
        <p className="small" role="status">
          {msg}
        </p>
      )}
      <p className="small">
        The link is long and random. Only people you send it to can open it, without signing in, and only this {kind}.
        It stops working after the time you chose, or as soon as you set it back to Private.
      </p>
    </Sheet>
  );
}

/** What someone opening a shared page sees. */
export function SharedPage() {
  const { token } = useParams();
  const q = useQuery({
    queryKey: ["shared-page", token],
    queryFn: async () =>
      must(await supabase.rpc("get_shared_page", { p_token: token })) as { title: string; blocks: Block[] } | null,
  });
  if (q.isLoading)
    return (
      <div className="auth">
        <p className="label">Opening…</p>
      </div>
    );
  if (!q.data)
    return (
      <div className="auth">
        <div className="box">
          <h1>Not available</h1>
          <p>This link is off or wrong.</p>
        </div>
      </div>
    );
  return (
    <div style={{ padding: "56px 20px 80px" }}>
      <div style={{ maxWidth: 720, margin: "0 auto 36px" }} className="label">
        Heni Barhoumi
      </div>
      <PageView title={q.data.title} blocks={q.data.blocks} />
    </div>
  );
}

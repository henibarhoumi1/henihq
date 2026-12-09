import { lazy, Suspense, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { BinaryFileData } from "@excalidraw/excalidraw/types";
import { must, supabase } from "@/lib/supabase";
import type { BoardData, BoardSource } from "./BoardCanvas";
import { ShareSheet } from "./PagesPage";
import { Confirm } from "@/components/Sheet";

// The whiteboard is big; it loads only when a board opens.
const BoardCanvas = lazy(() => import("./BoardCanvas"));

interface BoardRow { id: string; title: string; share_token: string | null; share_mode: "off" | "view" | "edit"; updated_at: string; rev: number }

export const useBoards = () =>
  useQuery({ queryKey: ["boards"], queryFn: async () =>
    must(await supabase.from("whiteboards").select("id, title, share_token, share_mode, updated_at, rev").order("updated_at", { ascending: false })) as BoardRow[] });

export async function createBoard(title = "Untitled board"): Promise<string> {
  return (must(await supabase.from("whiteboards").insert({ title }).select("id").single()) as { id: string }).id;
}

export function BoardsPage() {
  const boards = useBoards().data ?? [];
  const nav = useNavigate();
  return (
    <>
      <div className="head">
        <div className="t"><div className="label">Studio</div><h1 className="big">Whiteboards</h1><p className="lede">Moodboards, storyboards, plans. Share one to look at or to draw on together.</p></div>
        <button type="button" className="btn dark" onClick={async () => nav(`/whiteboards/${await createBoard()}`)}>New board</button>
      </div>
      <section>
        {boards.length === 0 && <p className="empty">No boards yet.</p>}
        {boards.map((b) => (
          <Link key={b.id} to={`/whiteboards/${b.id}`} className="row">
            <div className="r-title">{b.title}</div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {b.share_mode !== "off" && <span className="tag">{b.share_mode === "edit" ? "SHARED · EDIT" : "SHARED"}</span>}
              <span className="label">{new Date(b.updated_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
            </div>
          </Link>
        ))}
      </section>
    </>
  );
}

const ownerSource = (id: string): BoardSource => ({
  async load() {
    const r = must(await supabase.from("whiteboards").select("elements, files, rev").eq("id", id).single()) as BoardData;
    return { ...r, rev: Number(r.rev) };
  },
  async save(elements, files) {
    const r = must(await supabase.from("whiteboards").update({ elements, files }).eq("id", id).select("rev").single()) as { rev: number };
    return Number(r.rev);
  },
});

export function BoardScreen() {
  const { id } = useParams();
  const qc = useQueryClient();
  const nav = useNavigate();
  const board = useBoards().data?.find((b) => b.id === id);
  const [status, setStatus] = useState("");
  const [sharing, setSharing] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  const source = useMemo(() => ownerSource(id!), [id]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, margin: "-24px 0 -60px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0, flex: 1 }}>
          <Link to="/whiteboards" className="label">← Boards</Link>
          <input value={title ?? board?.title ?? ""} onChange={(e) => setTitle(e.target.value)} aria-label="Board name"
            onBlur={async () => { if (title?.trim()) { must(await supabase.from("whiteboards").update({ title: title.trim() }).eq("id", id!)); qc.invalidateQueries({ queryKey: ["boards"] }); } }}
            style={{ border: 0, outline: "none", fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em", minWidth: 0, flex: 1, background: "none" }} />
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span className="small" role="status" style={{ color: "var(--label)" }}>{status}</span>
          <button type="button" className="btn small line" onClick={() => setSharing(true)}>{board?.share_mode && board.share_mode !== "off" ? "Shared" : "Share"}</button>
          <Confirm className="btn small" onConfirm={async () => { must(await supabase.from("whiteboards").delete().eq("id", id!)); qc.invalidateQueries({ queryKey: ["boards"] }); nav("/whiteboards"); }} />
        </div>
      </div>
      <div style={{ position: "relative", height: "calc(100vh - 150px)", minHeight: 480, border: "1px solid var(--hair)", borderRadius: 12, overflow: "hidden" }}>
        <Suspense fallback={<p className="label" style={{ padding: 20 }}>Opening the board…</p>}>
          <BoardCanvas source={source} onStatus={setStatus} />
        </Suspense>
      </div>
      {sharing && board && <ShareSheet kind="board" id={board.id} mode={board.share_mode} token={board.share_token} path="/b/" modes={["off", "view", "edit"]} onClose={() => setSharing(false)} onChange={() => qc.invalidateQueries({ queryKey: ["boards"] })} />}
    </div>
  );
}

/** Someone with a board link: view, or draw along if the link allows it. No account needed. */
export function SharedBoard() {
  const { token } = useParams();
  const q = useQuery({ queryKey: ["shared-board", token], queryFn: async () => must(await supabase.rpc("get_shared_board", { p_token: token })) as (BoardData & { title: string; mode: string }) | null });
  const [status, setStatus] = useState("");
  const source = useMemo<BoardSource | null>(() => q.data ? ({
    readOnly: q.data.mode !== "edit",
    async load() { const r = must(await supabase.rpc("get_shared_board", { p_token: token })) as BoardData; return { ...r, rev: Number(r.rev) }; },
    async save(elements: unknown[], files: Record<string, BinaryFileData>) { return Number(must(await supabase.rpc("save_shared_board", { p_token: token, p_elements: elements, p_files: files }))); },
  }) : null, [q.data, token]);
  if (q.isLoading) return <div className="auth"><p className="label">Opening…</p></div>;
  if (!q.data || !source) return <div className="auth"><div className="box"><h1>Not available</h1><p>This link is off or wrong.</p></div></div>;
  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 18px", borderBottom: "1px solid var(--hair)" }}>
        <div><span className="label">Heni Barhoumi</span> <b style={{ marginLeft: 10 }}>{q.data.title}</b></div>
        <span className="small" style={{ color: "var(--label)" }}>{source.readOnly ? "View only" : status || "You can draw here"}</span>
      </div>
      <div style={{ position: "relative", flex: 1 }}>
        <Suspense fallback={<p className="label" style={{ padding: 20 }}>Opening the board…</p>}><BoardCanvas source={source} onStatus={setStatus} /></Suspense>
      </div>
    </div>
  );
}

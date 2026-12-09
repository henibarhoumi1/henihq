import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from "d3-force";
import { useContacts } from "@/lib/api";
import { useCollision, useLinks, useNoteActions, useNotes, useSuggestions } from "./api";
import { KINDS, label, type Kind, type Note } from "./model";
import { NoteSheet } from "./NoteSheet";

interface Node extends SimulationNodeDatum { id: string; text: string; kind: Kind | "person"; deg: number }
interface Edge { s: string; t: string; kind: "link" | "person" }

const W = 1000, H = 720;
const seed = (id: string, salt: number) => { let h = salt; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return (h % 1000) / 1000; };

export function BrainPage() {
  const notes = useNotes().data ?? [];
  const links = useLinks().data ?? [];
  const contacts = useContacts().data ?? [];
  const act = useNoteActions();
  const [params, setParams] = useSearchParams();
  const [sel, setSel] = useState<string | null>(null);
  const [kinds, setKinds] = useState<Kind[]>([]);
  const [people, setPeople] = useState(true);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Note | null | "new">(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const sugg = useSuggestions(sel && !sel.startsWith("p:") ? sel : null).data ?? [];

  useEffect(() => { if (params.get("capture")) { setEdit("new"); setParams({}, { replace: true }); } }, [params, setParams]);

  const byId = useMemo(() => Object.fromEntries(notes.map((n) => [n.id, n])), [notes]);
  const linked = useMemo(() => links.filter((l) => l.state === "linked"), [links]);

  // The layout: worked out once per change of notes and links, the same every time for the same data.
  const graph = useMemo(() => {
    const shown = notes.filter((n) => !kinds.length || kinds.includes(n.kind));
    const ids = new Set(shown.map((n) => n.id));
    const edges: Edge[] = linked.filter((l) => ids.has(l.a) && ids.has(l.b)).map((l) => ({ s: l.a, t: l.b, kind: "link" }));
    const nodes: Node[] = shown.map((n) => ({ id: n.id, text: label(n), kind: n.kind, deg: 0 }));
    if (people) {
      const ppl = new Set(shown.flatMap((n) => n.people));
      for (const p of ppl) { const c = contacts.find((x) => x.id === p); if (c) nodes.push({ id: "p:" + p, text: c.name, kind: "person", deg: 0 }); }
      for (const n of shown) for (const p of n.people) if (ppl.has(p) && contacts.some((c) => c.id === p)) edges.push({ s: n.id, t: "p:" + p, kind: "person" });
    }
    const deg: Record<string, number> = {};
    for (const e of edges) { deg[e.s] = (deg[e.s] ?? 0) + 1; deg[e.t] = (deg[e.t] ?? 0) + 1; }
    for (const n of nodes) { n.deg = deg[n.id] ?? 0; n.x = W / 2 + (seed(n.id, 7) - 0.5) * W * 0.8; n.y = H / 2 + (seed(n.id, 13) - 0.5) * H * 0.8; }
    const sim = forceSimulation(nodes)
      .force("link", forceLink<Node, { source: string; target: string }>(edges.map((e) => ({ source: e.s, target: e.t }))).id((d) => d.id).distance(110).strength(0.5))
      .force("charge", forceManyBody().strength(-420))
      .force("collide", forceCollide(44))
      .force("x", forceX(W / 2).strength(0.04)).force("y", forceY(H / 2).strength(0.05))
      .force("center", forceCenter(W / 2, H / 2)).stop();
    for (let i = 0; i < 260; i++) sim.tick();
    // Fill the frame: stretch the finished layout to the canvas, keeping its proportions, with room for labels.
    const xs = nodes.map((n) => n.x ?? 0), ys = nodes.map((n) => n.y ?? 0);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const pad = 90, k = Math.min((W - pad * 2) / Math.max(x1 - x0, 1), (H - pad * 2) / Math.max(y1 - y0, 1), 2.2);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const pos = Object.fromEntries(nodes.map((n) => [n.id, { x: W / 2 + ((n.x ?? 0) - cx) * k, y: H / 2 + ((n.y ?? 0) - cy) * k }]));
    return { nodes, edges, pos };
  }, [notes, linked, contacts, kinds, people]);

  const near = useMemo(() => {
    if (!sel) return null;
    const s = new Set([sel]);
    for (const e of graph.edges) { if (e.s === sel) s.add(e.t); if (e.t === sel) s.add(e.s); }
    for (const g of sugg) s.add(g.id);
    return s;
  }, [sel, graph.edges, sugg]);
  const match = q.trim().toLowerCase();

  // Pan by dragging the background, zoom with the wheel or the buttons.
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const down = (e: RPE<SVGSVGElement>) => { if ((e.target as Element).closest("[data-node]")) return; drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e: RPE<SVGSVGElement>) => {
    if (!drag.current || !svg.current) return;
    const scale = W / svg.current.clientWidth / view.k;
    setView({ ...view, x: drag.current.vx + (e.clientX - drag.current.x) * scale, y: drag.current.vy + (e.clientY - drag.current.y) * scale });
  };
  const zoom = (f: number) => setView((v) => ({ ...v, k: Math.min(3, Math.max(0.4, v.k * f)) }));

  const selNote = sel && !sel.startsWith("p:") ? byId[sel] : null;
  const selPerson = sel?.startsWith("p:") ? contacts.find((c) => "p:" + c.id === sel) : null;
  const myLinks = selNote ? linked.filter((l) => l.a === sel || l.b === sel).map((l) => byId[l.a === sel ? l.b : l.a]).filter(Boolean) : [];

  return (
    <>
      <div className="head">
        <div className="t"><div className="label">Mind</div><h1 className="big">Brain</h1></div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link to="/journal" className="btn">Journal</Link>
          <button type="button" className="btn dark" onClick={() => setEdit("new")}>Capture</button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <div className="chips">
          <button type="button" className={"chip" + (!kinds.length ? " on" : "")} onClick={() => setKinds([])}>All</button>
          {KINDS.map((k) => <button type="button" key={k.id} className={"chip" + (kinds.includes(k.id) ? " on" : "")} onClick={() => setKinds(kinds.includes(k.id) ? kinds.filter((x) => x !== k.id) : [...kinds, k.id])}>{k.name}</button>)}
          <button type="button" className={"chip" + (people ? " on" : "")} onClick={() => setPeople(!people)}>People</button>
        </div>
        <input className="input" placeholder="Find a note" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 220, marginLeft: "auto" }} aria-label="Find a note" />
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 28, alignItems: "flex-start" }}>
        <section aria-label="Graph" style={{ flex: "999 1 520px", minWidth: 0, position: "relative", border: "1px solid var(--hair)", borderRadius: 12, overflow: "hidden" }}>
          {notes.length === 0 ? (
            <div style={{ padding: 48, display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start", minHeight: 360 }}>
              <h2 className="sec">Empty for now</h2>
              <p style={{ margin: 0, maxWidth: 420 }}>Dump ideas, thoughts, decisions and dreams here. Each one becomes a point; the ones that belong together find each other, even when they're written months apart.</p>
              <button type="button" className="btn dark" onClick={() => setEdit("new")}>Write the first one</button>
            </div>
          ) : (
            <svg ref={svg} viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", touchAction: "none", cursor: drag.current ? "grabbing" : "grab", background: "transparent" }}
              onPointerDown={down} onPointerMove={move} onPointerUp={() => (drag.current = null)} onWheel={(e) => zoom(e.deltaY < 0 ? 1.1 : 0.9)}
              role="group" aria-label="Notes and how they connect">
              <g transform={`translate(${W / 2 + view.x} ${H / 2 + view.y}) scale(${view.k}) translate(${-W / 2} ${-H / 2})`}>
                {graph.edges.map((e, i) => {
                  const a = graph.pos[e.s], b = graph.pos[e.t]; if (!a || !b) return null;
                  const hot = sel && (e.s === sel || e.t === sel);
                  return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={hot ? "#ffffff" : e.kind === "person" ? "rgba(203,190,246,0.4)" : "rgba(255,255,255,0.2)"} strokeWidth={hot ? 1.5 : 1} />;
                })}
                {sel && graph.pos[sel] && sugg.map((g) => graph.pos[g.id] && (
                  <line key={"s" + g.id} x1={graph.pos[sel].x} y1={graph.pos[sel].y} x2={graph.pos[g.id].x} y2={graph.pos[g.id].y} stroke="#a996f7" strokeWidth={1.5} strokeDasharray="5 4" />
                ))}
                {graph.nodes.map((n) => {
                  const p = graph.pos[n.id]; const on = n.id === sel;
                  const dim = (near && !near.has(n.id)) || (match && !n.text.toLowerCase().includes(match));
                  const r = 7 + Math.min(n.deg, 8) * 2;
                  const fill = on ? "#a996f7" : n.kind === "idea" ? "#ffffff" : n.kind === "person" ? "#cbbef6" : n.kind === "decision" ? "#ffffff" : n.kind === "journal" ? "rgba(255,255,255,0.55)" : "#07060a";
                  const stroke = on ? "#a996f7" : n.kind === "dream" ? "#a996f7" : n.kind === "person" ? "#cbbef6" : n.kind === "journal" ? "rgba(255,255,255,0.55)" : "#ffffff";
                  return (
                    <g key={n.id} data-node transform={`translate(${p.x} ${p.y})`} opacity={dim ? 0.25 : 1} style={{ cursor: "pointer" }}
                      role="button" tabIndex={0} aria-label={`${n.kind}: ${n.text}`} aria-pressed={on}
                      onClick={() => setSel(on ? null : n.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(on ? null : n.id); } }}>
                      {n.kind === "decision" || n.kind === "person"
                        ? <rect x={-r} y={-r} width={r * 2} height={r * 2} rx={2} fill={fill} stroke={stroke} strokeWidth={1.5} />
                        : <circle r={r} fill={fill} stroke={stroke} strokeWidth={1.5} />}
                      <text y={r + 16} textAnchor="middle" fontSize={14} fontWeight={on ? 700 : 400} fill="#ffffff" style={{ paintOrder: "stroke", stroke: "#07060a", strokeWidth: 4, fontFamily: "var(--sans)" }}>
                        {n.text.length > 28 ? n.text.slice(0, 27) + "…" : n.text}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          )}
          {notes.length > 0 && (
            <div style={{ padding: "10px 14px", borderTop: "1px solid var(--hair)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span className="label">● idea · ○ thought, goal · ■ decision · lilac ■ person · lilac ○ dream · dashed = might connect</span>
              <span style={{ display: "flex", gap: 6 }}>
                <button type="button" className="btn small" onClick={() => zoom(1.25)} aria-label="Zoom in">+</button>
                <button type="button" className="btn small" onClick={() => zoom(0.8)} aria-label="Zoom out">−</button>
                <button type="button" className="btn small" onClick={() => setView({ x: 0, y: 0, k: 1 })}>Fit</button>
              </span>
            </div>
          )}
        </section>

        <aside style={{ flex: "1 1 320px", maxWidth: 440, display: "flex", flexDirection: "column", gap: 22 }}>
          {selNote ? (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div className="label violet">{KINDS.find((k) => k.id === selNote.kind)?.one} · {new Date(selNote.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</div>
                <h2 style={{ margin: 0, fontSize: 26, lineHeight: 1.15, letterSpacing: "-0.02em" }}>{label(selNote)}</h2>
                {selNote.sealed ? <p className="small" style={{ margin: 0 }}>Sealed. Open it to read, with the Vault open.</p>
                  : selNote.body && <p style={{ margin: 0, whiteSpace: "pre-line", lineHeight: 1.55 }}>{selNote.body.length > 600 ? selNote.body.slice(0, 600) + "…" : selNote.body}</p>}
                <div><button type="button" className="btn small" onClick={() => setEdit(selNote)}>Edit</button></div>
              </div>
              <div>
                <div className="label" style={{ paddingBottom: 8, borderBottom: "1px solid var(--line)" }}>Linked</div>
                {myLinks.length === 0 && <p className="small" style={{ padding: "12px 0" }}>Nothing linked yet.</p>}
                {myLinks.map((m) => (
                  <div key={m.id} className="row" style={{ padding: "11px 0" }}>
                    <button type="button" onClick={() => setSel(m.id)} style={{ border: 0, background: "none", padding: 0, textAlign: "left", fontSize: 14 }}>{label(m)}</button>
                    <button type="button" className="small" style={{ border: 0, background: "none" }} onClick={() => act.unlink(selNote.id, m.id)} aria-label={`Unlink ${label(m)}`}>Unlink</button>
                  </div>
                ))}
              </div>
              <div className="card soft" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div className="label violet">Might connect</div>
                {sugg.length === 0 && <p className="small" style={{ margin: 0 }}>Nothing yet. Suggestions appear as you write more, and a new note takes a few seconds to be read.</p>}
                {sugg.map((g) => (
                  <div key={g.id} style={{ display: "flex", flexDirection: "column", gap: 6, paddingBottom: 10, borderBottom: "1px solid var(--hair)" }}>
                    <button type="button" onClick={() => setSel(g.id)} style={{ border: 0, background: "none", padding: 0, textAlign: "left", fontWeight: 700 }}>{g.title}</button>
                    <span className="small">{g.reason || "related"}</span>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button type="button" className="btn small dark" onClick={() => act.link(selNote.id, g.id)}>Link</button>
                      <button type="button" className="btn small" onClick={() => act.link(selNote.id, g.id, "dismissed")}>Not related</button>
                    </div>
                  </div>
                ))}
                <p className="small" style={{ margin: 0, color: "var(--violet-ink)" }}>From what notes mean, the tags and people they share, and how far apart they were written. Nothing links without you.</p>
              </div>
            </>
          ) : selPerson ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="label violet">Person</div>
              <h2 style={{ margin: 0, fontSize: 26 }}>{selPerson.name}</h2>
              {notes.filter((n) => n.people.includes(selPerson.id)).map((n) => <button key={n.id} type="button" className="row click" onClick={() => setSel(n.id)}><span className="r-title">{label(n)}</span><span className="label">{n.kind}</span></button>)}
              <Link to="/contacts" className="small">Open in Contacts</Link>
            </div>
          ) : (
            <>
              <Collision byId={byId} onOpen={setSel} />
              <div>
                <div className="label" style={{ paddingBottom: 8, borderBottom: "1px solid var(--line)" }}>Latest</div>
                {notes.slice(0, 8).map((n) => <button key={n.id} type="button" className="row click" onClick={() => setSel(n.id)}><span className="r-title" style={{ fontSize: 14 }}>{label(n)}</span><span className="label">{n.kind}</span></button>)}
              </div>
            </>
          )}
        </aside>
      </div>
      {edit && <NoteSheet note={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={(n) => setSel(n.id)} />}
    </>
  );
}

export function Collision({ byId, onOpen }: { byId: Record<string, Note>; onOpen?: (id: string) => void }) {
  const c = useCollision().data;
  const act = useNoteActions();
  const a = c ? byId[c.a] : null, b = c ? byId[c.b] : null;
  if (!a || !b) return (
    <div className="card soft" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="label violet">Today's collision</div>
      <p style={{ margin: 0, fontSize: 14 }}>Once you have notes written a couple of months apart, two of them that belong together show up here each day.</p>
    </div>
  );
  const when = (n: Note) => new Date(n.created_at).toLocaleDateString("en-GB", { month: "long", year: "numeric" }).toUpperCase();
  return (
    <div className="card soft" style={{ display: "flex", flexDirection: "column", gap: 12, padding: 22 }}>
      <div className="label violet">Today's collision</div>
      {[a, b].map((n) => (
        <button key={n.id} type="button" onClick={() => onOpen?.(n.id)} style={{ border: 0, background: "none", padding: 0, textAlign: "left", display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ fontSize: 18, lineHeight: 1.35 }}>“{label(n)}”</span>
          <span className="label violet">{when(n)} · {n.kind}</span>
        </button>
      ))}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <b style={{ fontSize: 14, marginRight: "auto" }}>Written far apart. Link them?</b>
        <button type="button" className="btn small dark" onClick={() => act.link(a.id, b.id)}>Link</button>
        <button type="button" className="btn small" onClick={() => act.link(a.id, b.id, "dismissed")}>Not related</button>
      </div>
    </div>
  );
}

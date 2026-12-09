import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Icon } from "@/components/Icon";
import { useContacts } from "@/lib/api";
import { useLinks, useNoteActions, useNotes, useSuggestions } from "./api";
import { BrainCanvas, KIND_COLOR, type BrainHandle } from "./BrainCanvas";
import { Collision } from "./Collision";
import { build, insights, layout, timeline } from "./graph";
import { KINDS, label, type Kind, type Note } from "./model";
import { NoteSheet } from "./NoteSheet";

const SINCE = [
  ["all", "All time"],
  ["365", "Year"],
  ["90", "90 days"],
  ["30", "30 days"],
] as const;

/** Your notes as a living map: themes as islands, links as threads, the patterns worth a look on the side. */
export function BrainPage() {
  const notesQ = useNotes();
  const notes = useMemo(() => notesQ.data ?? [], [notesQ.data]);
  const links = useLinks().data ?? [];
  const contacts = useContacts().data ?? [];
  const act = useNoteActions();
  const [params, setParams] = useSearchParams();
  const [sel, setSel] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [kinds, setKinds] = useState<Kind[]>([]);
  const [people, setPeople] = useState(true);
  const [halos, setHalos] = useState(true);
  const [mode, setMode] = useState<"map" | "time">("map");
  const [since, setSince] = useState<(typeof SINCE)[number][0]>("all");
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Note | null | "new">(null);
  const [full, setFull] = useState(false);
  const [hint, setHint] = useState(() => {
    try {
      return !localStorage.getItem("hq.brain.hint");
    } catch {
      return true;
    }
  });
  const canvas = useRef<BrainHandle>(null);
  const search = useRef<HTMLInputElement>(null);
  const sugg = useSuggestions(sel && !sel.startsWith("p:") ? sel : null).data ?? [];

  useEffect(() => {
    if (params.get("capture")) {
      setEdit("new");
      setParams({}, { replace: true });
    }
  }, [params, setParams]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
      if (e.key === "/") {
        e.preventDefault();
        search.current?.focus();
      }
      if (e.key === "n" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setEdit("new");
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => {
    document.body.style.overflow = full ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [full]);

  const byId = useMemo(() => Object.fromEntries(notes.map((n) => [n.id, n])), [notes]);
  const linked = useMemo(() => links.filter((l) => l.state === "linked"), [links]);
  const shown = useMemo(() => {
    const cut = since === "all" ? 0 : Date.now() - Number(since) * 864e5;
    return notes.filter((n) => (!kinds.length || kinds.includes(n.kind)) && Date.parse(n.created_at) >= cut);
  }, [notes, kinds, since]);
  const g = useMemo(() => build(shown, linked, contacts, people), [shown, linked, contacts, people]);
  const mapPos = useMemo(() => layout(g.nodes, g.edges), [g]);
  const time = useMemo(() => (g.nodes.length ? timeline(g.nodes) : null), [g]);
  const pos = mode === "time" && time ? time.pos : mapPos;
  const ins = useMemo(() => insights(shown, g.nodes, g.edges, mapPos), [shown, g, mapPos]);

  const match = q.trim().toLowerCase();
  const hits = useMemo(
    () =>
      match
        ? g.nodes
            .filter(
              (n) =>
                n.text.toLowerCase().includes(match) ||
                (byId[n.id] && !byId[n.id].sealed && byId[n.id].body.toLowerCase().includes(match)),
            )
            .slice(0, 8)
        : [],
    [match, g.nodes, byId],
  );
  const hitSet = useMemo(() => new Set(hits.map((h) => h.id)), [hits]);
  const dim = useCallback((id: string) => !!match && !hitSet.has(id), [match, hitSet]);
  const select = useCallback(
    (id: string | null) => {
      setSel(id);
      if (hint) {
        setHint(false);
        try {
          localStorage.setItem("hq.brain.hint", "1");
        } catch {
          /* */
        }
      }
    },
    [hint],
  );
  const go = (id: string) => {
    setSel(id);
    canvas.current?.flyTo(id);
  };

  const selNote = sel && !sel.startsWith("p:") ? byId[sel] : null;
  const selPerson = sel?.startsWith("p:") ? contacts.find((c) => "p:" + c.id === sel) : null;
  const myLinks = selNote
    ? linked
        .filter((l) => l.a === sel || l.b === sel)
        .map((l) => byId[l.a === sel ? l.b : l.a])
        .filter(Boolean)
    : [];
  const theme = sel ? ins.themes.find((t) => t.id === g.nodes.find((n) => n.id === sel)?.cluster) : null;
  const hov = hover ? g.nodes.find((n) => n.id === hover) : null;

  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Mind</div>
          <h1 className="big">Brain</h1>
          <span className="small">
            {notes.length} notes · {ins.themes.length} themes · {linked.length} links
            {ins.loose.length ? ` · ${ins.loose.length} loose` : ""}
          </span>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link to="/journal" className="btn">
            <Icon name="journal" size={16} />
            Journal
          </Link>
          <button type="button" className="btn dark" onClick={() => setEdit("new")}>
            <Icon name="plus" size={16} />
            Capture
          </button>
        </div>
      </div>

      <div className="brain-tools">
        <div className="seg" role="group" aria-label="View">
          <button type="button" className={mode === "map" ? "on" : ""} onClick={() => setMode("map")}>
            Map
          </button>
          <button type="button" className={mode === "time" ? "on" : ""} onClick={() => setMode("time")}>
            Timeline
          </button>
        </div>
        <div className="chips brain-kinds">
          {KINDS.map((k) => (
            <button
              type="button"
              key={k.id}
              className={"chip" + (kinds.includes(k.id) ? " on" : "")}
              onClick={() => setKinds(kinds.includes(k.id) ? kinds.filter((x) => x !== k.id) : [...kinds, k.id])}
            >
              <i className="kdot" style={{ background: KIND_COLOR[k.id] }} />
              {k.name}
            </button>
          ))}
          <button type="button" className={"chip" + (people ? " on" : "")} onClick={() => setPeople(!people)}>
            <i className="kdot" style={{ background: KIND_COLOR.person, borderRadius: 3 }} />
            People
          </button>
        </div>
        <select
          className="input"
          style={{ width: "auto", minHeight: 38 }}
          value={since}
          onChange={(e) => setSince(e.target.value as typeof since)}
          aria-label="Since"
        >
          {SINCE.map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
        <div className="search-field brain-search">
          <Icon name="search" size={16} />
          <input
            ref={search}
            placeholder="Find (press /)"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && hits[0]) {
                go(hits[0].id);
              }
              if (e.key === "Escape") {
                setQ("");
                (e.target as HTMLInputElement).blur();
              }
            }}
            aria-label="Find a note"
          />
          {hits.length > 0 && (
            <div className="search-pop">
              {hits.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    go(h.id);
                  }}
                >
                  <i className="kdot" style={{ background: KIND_COLOR[h.kind] }} />
                  {h.text}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="brain-layout">
        <section className={"brain-stage" + (full ? " full" : "")} aria-label="Map of your notes">
          {notesQ.isLoading && !notes.length ? (
            <div className="skeleton" style={{ position: "absolute", inset: 0 }} />
          ) : notes.length === 0 ? (
            <div style={{ padding: 40, display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start" }}>
              <h2 className="sec">Empty for now</h2>
              <p style={{ margin: 0, maxWidth: 440 }}>
                Dump ideas, thoughts, decisions and dreams here. Each becomes a point; linked ones form themes, and HQ
                points out what keeps coming back.
              </p>
              <button type="button" className="btn dark" onClick={() => setEdit("new")}>
                Write the first one
              </button>
            </div>
          ) : (
            <>
              <BrainCanvas
                ref={canvas}
                nodes={g.nodes}
                edges={g.edges}
                pos={pos}
                clusters={ins.themes}
                selected={sel}
                suggestions={sugg.map((x) => x.id)}
                dim={dim}
                onSelect={select}
                onHover={setHover}
                showHalos={halos}
                lanes={
                  mode === "time" && time
                    ? { t0: time.t0, t1: time.t1, W: time.W, laneH: time.laneH, count: time.lanes.length }
                    : null
                }
              />
              <div className="brain-float tl">
                <button type="button" className={"chip" + (halos ? " on" : "")} onClick={() => setHalos(!halos)}>
                  Themes
                </button>
              </div>
              <div className="brain-float tr">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => canvas.current?.zoomBy(1.4)}
                  aria-label="Zoom in"
                >
                  <Icon name="plus" size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => canvas.current?.zoomBy(1 / 1.4)}
                  aria-label="Zoom out"
                >
                  <Icon name="minus" size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => canvas.current?.fit()}
                  aria-label="See everything"
                >
                  <Icon name="grid" size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setFull(!full)}
                  aria-label={full ? "Leave full screen" : "Full screen"}
                >
                  <Icon name={full ? "close" : "external"} size={16} />
                </button>
              </div>
              {hov && hov.id !== sel && (
                <div className="brain-hover">
                  <i className="kdot" style={{ background: KIND_COLOR[hov.kind] }} />
                  {hov.text}
                  <span className="small">
                    {" "}
                    · {hov.deg} link{hov.deg === 1 ? "" : "s"}
                  </span>
                </div>
              )}
              {hint && (
                <div className="brain-hint">
                  Two fingers to move · pinch to zoom · double-click to dive in · <b>/</b> to search
                </div>
              )}
              {full && selNote && (
                <div className="brain-card">
                  <b>{label(selNote)}</b>
                  {!selNote.sealed && selNote.body && (
                    <p className="small" style={{ margin: 0 }}>
                      {selNote.body.slice(0, 220)}
                    </p>
                  )}
                  <button type="button" className="btn small" onClick={() => setEdit(selNote)}>
                    Open
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        <aside className="brain-side">
          {selNote ? (
            <div className="panel">
              <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
                <span className="label" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <i className="kdot" style={{ background: KIND_COLOR[selNote.kind] }} />
                  {KINDS.find((k) => k.id === selNote.kind)?.one} ·{" "}
                  {new Date(selNote.created_at).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </span>
                <button type="button" className="icon-btn sm" onClick={() => setSel(null)} aria-label="Close">
                  <Icon name="close" size={14} />
                </button>
              </div>
              <h2 style={{ margin: 0, fontSize: 24, lineHeight: 1.2, letterSpacing: "-0.02em" }}>{label(selNote)}</h2>
              {theme && (
                <button
                  type="button"
                  className="tag"
                  style={{ alignSelf: "flex-start", border: 0 }}
                  onClick={() => canvas.current?.flyToPoint(theme, 1)}
                >
                  Theme: {theme.name}
                </button>
              )}
              {selNote.sealed ? (
                <p className="small" style={{ margin: 0 }}>
                  Sealed. Open it with the Vault unlocked.
                </p>
              ) : (
                selNote.body && (
                  <p style={{ margin: 0, whiteSpace: "pre-line", lineHeight: 1.55 }}>
                    {selNote.body.length > 700 ? selNote.body.slice(0, 700) + "…" : selNote.body}
                  </p>
                )
              )}
              {selNote.tags.length > 0 && (
                <div className="chips">
                  {selNote.tags.map((t) => (
                    <button key={t} type="button" className="chip small-chip" onClick={() => setQ(t)}>
                      #{t}
                    </button>
                  ))}
                </div>
              )}
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn small" onClick={() => setEdit(selNote)}>
                  <Icon name="edit" size={14} />
                  Edit
                </button>
                <button type="button" className="btn small" onClick={() => canvas.current?.flyTo(selNote.id)}>
                  Focus
                </button>
              </div>
              <div className="label" style={{ marginTop: 6 }}>
                Linked · {myLinks.length}
              </div>
              {myLinks.length === 0 && (
                <p className="small" style={{ margin: 0 }}>
                  Nothing linked yet.
                </p>
              )}
              {myLinks.map((m) => (
                <div key={m.id} className="row" style={{ padding: "9px 0" }}>
                  <button
                    type="button"
                    onClick={() => go(m.id)}
                    style={{
                      border: 0,
                      background: "none",
                      padding: 0,
                      textAlign: "left",
                      fontSize: 14,
                      display: "flex",
                      gap: 8,
                      alignItems: "center",
                    }}
                  >
                    <i className="kdot" style={{ background: KIND_COLOR[m.kind] }} />
                    {label(m)}
                  </button>
                  <button
                    type="button"
                    className="small"
                    style={{ border: 0, background: "none" }}
                    onClick={() => act.unlink(selNote.id, m.id)}
                    aria-label={`Unlink ${label(m)}`}
                  >
                    Unlink
                  </button>
                </div>
              ))}
              <div className="card soft" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div className="label violet">Might connect</div>
                {sugg.length === 0 && (
                  <p className="small" style={{ margin: 0 }}>
                    Nothing yet. Suggestions come from what notes mean, shared tags and people.
                  </p>
                )}
                {sugg.map((s) => (
                  <div
                    key={s.id}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      paddingBottom: 8,
                      borderBottom: "1px solid var(--hair)",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => go(s.id)}
                      style={{ border: 0, background: "none", padding: 0, textAlign: "left", fontWeight: 650 }}
                    >
                      {s.title}
                    </button>
                    <span className="small">{s.reason || "related"}</span>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button type="button" className="btn small dark" onClick={() => act.link(selNote.id, s.id)}>
                        Link
                      </button>
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => act.link(selNote.id, s.id, "dismissed")}
                      >
                        Not related
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : selPerson ? (
            <div className="panel">
              <div className="label violet">Person</div>
              <h2 style={{ margin: 0, fontSize: 24 }}>{selPerson.name}</h2>
              {notes
                .filter((n) => n.people.includes(selPerson.id))
                .map((n) => (
                  <button key={n.id} type="button" className="row click" onClick={() => go(n.id)}>
                    <span className="r-title" style={{ fontSize: 14 }}>
                      {label(n)}
                    </span>
                    <span className="label">{n.kind}</span>
                  </button>
                ))}
              <Link to="/contacts" className="small">
                Open in Contacts
              </Link>
            </div>
          ) : (
            <Insights
              ins={ins}
              byId={byId}
              go={go}
              canvas={canvas}
              onTheme={(t) => canvas.current?.flyToPoint(t, Math.min(1.6, 260 / t.r))}
            />
          )}
        </aside>
      </div>
      {edit && (
        <NoteSheet note={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={(n) => setSel(n.id)} />
      )}
    </>
  );
}

function Insights({
  ins,
  byId,
  go,
  onTheme,
}: {
  ins: ReturnType<typeof insights>;
  byId: Record<string, Note>;
  go: (id: string) => void;
  canvas: React.RefObject<BrainHandle | null>;
  onTheme: (t: ReturnType<typeof insights>["themes"][number]) => void;
}) {
  return (
    <>
      <Collision byId={byId} onOpen={go} />
      {ins.themes.length > 0 && (
        <div className="panel">
          <div className="pill-head">
            <h2>Themes</h2>
            <span className="small">groups your links made</span>
          </div>
          {ins.themes.slice(0, 7).map((t) => (
            <button key={t.id} type="button" className="theme-row" onClick={() => onTheme(t)}>
              <i style={{ background: ["#cbbef6", "#b5dcff", "#b9f2cf", "#ffd8b0", "#f3d1ff", "#fff1a8"][t.id % 6] }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ textTransform: "capitalize" }}>{t.name}</b>
                <span className="small" style={{ display: "block" }}>
                  {t.size} notes{t.recent ? ` · ${t.recent} this month` : ""}
                </span>
              </span>
              <Icon name="chevron" size={15} />
            </button>
          ))}
        </div>
      )}
      {(ins.rising.length > 0 || ins.hubs.length > 0) && (
        <div className="panel">
          {ins.rising.length > 0 && (
            <>
              <div className="pill-head">
                <h2>On your mind lately</h2>
              </div>
              <div className="chips">
                {ins.rising.map((r) => (
                  <span key={r.word} className="tag up">
                    {r.word} · {r.now}×
                  </span>
                ))}
              </div>
              <p className="small" style={{ margin: 0 }}>
                Words in your last 30 days of notes that weren't there much before.
              </p>
            </>
          )}
          {ins.hubs.length > 0 && (
            <>
              <div className="pill-head" style={{ marginTop: 6 }}>
                <h2>Hubs</h2>
                <span className="small">most connected</span>
              </div>
              {ins.hubs.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className="row click"
                  onClick={() => go(h.id)}
                  style={{ padding: "8px 0" }}
                >
                  <span className="r-title" style={{ fontSize: 14, display: "flex", gap: 8, alignItems: "center" }}>
                    <i className="kdot" style={{ background: KIND_COLOR[h.kind] }} />
                    {h.text}
                  </span>
                  <span className="small">{h.deg}</span>
                </button>
              ))}
            </>
          )}
          {ins.bridges.length > 0 && (
            <>
              <div className="pill-head" style={{ marginTop: 6 }}>
                <h2>Bridges</h2>
                <span className="small">join two themes</span>
              </div>
              {ins.bridges.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className="row click"
                  onClick={() => go(h.id)}
                  style={{ padding: "8px 0" }}
                >
                  <span className="r-title" style={{ fontSize: 14 }}>
                    {h.text}
                  </span>
                </button>
              ))}
            </>
          )}
        </div>
      )}
      {(ins.openDecisions.length > 0 || ins.dormant.length > 0 || ins.loose.length > 0) && (
        <div className="panel">
          {ins.openDecisions.length > 0 && (
            <>
              <div className="pill-head">
                <h2>Decisions to close</h2>
              </div>
              {ins.openDecisions.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className="row click"
                  onClick={() => go(n.id)}
                  style={{ padding: "8px 0" }}
                >
                  <span className="r-title" style={{ fontSize: 14 }}>
                    {label(n)}
                  </span>
                  <span className="small">{n.review_on ? "review due" : "no outcome"}</span>
                </button>
              ))}
            </>
          )}
          {ins.dormant.length > 0 && (
            <>
              <div className="pill-head" style={{ marginTop: 6 }}>
                <h2>Worth reviving</h2>
                <span className="small">untouched 3+ months</span>
              </div>
              {ins.dormant.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className="row click"
                  onClick={() => go(n.id)}
                  style={{ padding: "8px 0" }}
                >
                  <span className="r-title" style={{ fontSize: 14 }}>
                    {label(n)}
                  </span>
                  <span className="small">
                    {new Date(n.updated_at).toLocaleDateString("en-GB", { month: "short", year: "2-digit" })}
                  </span>
                </button>
              ))}
            </>
          )}
          {ins.loose.length > 0 && (
            <>
              <div className="pill-head" style={{ marginTop: 6 }}>
                <h2>Loose ends · {ins.loose.length}</h2>
              </div>
              <p className="small" style={{ margin: 0 }}>
                Notes with no links. Open one: HQ suggests where it belongs.
              </p>
              {ins.loose.slice(0, 4).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className="row click"
                  onClick={() => go(n.id)}
                  style={{ padding: "8px 0" }}
                >
                  <span className="r-title" style={{ fontSize: 14 }}>
                    {n.text}
                  </span>
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </>
  );
}

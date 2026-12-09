import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { block, numberOf, shortcut, TYPES, type Block, type BlockType } from "./blocks";

const STYLE: Record<BlockType, React.CSSProperties> = {
  h1: { fontSize: "var(--t-title)", fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1.15, marginTop: 18 },
  h2: { fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.2, marginTop: 22 },
  h3: { fontSize: 20, fontWeight: 700, lineHeight: 1.3, marginTop: 14 },
  text: { fontSize: 16, lineHeight: 1.65 },
  bullet: { fontSize: 16, lineHeight: 1.65 },
  number: { fontSize: 16, lineHeight: 1.65 },
  todo: { fontSize: 16, lineHeight: 1.65 },
  quote: { fontSize: 20, lineHeight: 1.5, borderLeft: "2px solid var(--lilac)", paddingLeft: 16 },
  callout: { fontSize: 16, lineHeight: 1.6, background: "var(--lilac-soft)", borderRadius: 10, padding: "12px 14px" },
  code: {
    fontFamily: "var(--mono)",
    fontSize: 14,
    lineHeight: 1.6,
    background: "var(--surface-2)",
    borderRadius: 8,
    padding: "12px 14px",
  },
  divider: {},
  image: { fontSize: 14 },
};

function Area({
  b,
  onChange,
  onKey,
  setRef,
  placeholder,
  readOnly,
}: {
  b: Block;
  onChange: (t: string) => void;
  onKey: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  setRef: (el: HTMLTextAreaElement | null) => void;
  placeholder?: string;
  readOnly?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) {
      el.style.height = "0px";
      el.style.height = el.scrollHeight + "px";
    }
  }, [b.text, b.type]);
  return (
    <textarea
      ref={(el) => {
        ref.current = el;
        setRef(el);
      }}
      value={b.text}
      rows={1}
      readOnly={readOnly}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKey}
      aria-label={TYPES.find((t) => t.id === b.type)?.name}
      style={{
        border: 0,
        ...STYLE[b.type],
        display: "block",
        width: "100%",
        outline: "none",
        resize: "none",
        overflow: "hidden",
        fontFamily: b.type === "code" ? "var(--mono)" : "var(--sans)",
        color: "var(--ink)",
        background: STYLE[b.type].background ?? "transparent",
        margin: 0,
      }}
    />
  );
}

/** A clean writing surface: one block per line, "/" for the menu, Markdown-ish shortcuts while typing. */
export function PageEditor({ blocks, onChange }: { blocks: Block[]; onChange: (b: Block[]) => void }) {
  const refs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const [focus, setFocus] = useState<{ id: string; pos: number } | null>(null);
  const [menu, setMenu] = useState<{ id: string; q: string } | null>(null);
  const [mi, setMi] = useState(0);

  useEffect(() => {
    if (!focus) return;
    const el = refs.current[focus.id];
    if (el) {
      el.focus();
      const p = Math.min(focus.pos, el.value.length);
      el.setSelectionRange(p, p);
    }
    setFocus(null);
  }, [focus, blocks]);

  const set = useCallback(
    (i: number, p: Partial<Block>) => onChange(blocks.map((b, j) => (j === i ? { ...b, ...p } : b))),
    [blocks, onChange],
  );
  const options = menu ? TYPES.filter((t) => t.name.toLowerCase().includes(menu.q.toLowerCase())) : [];

  function turn(i: number, type: BlockType) {
    const b = blocks[i];
    if (type === "divider") {
      const nb = block();
      onChange([...blocks.slice(0, i), { ...b, type, text: "" }, nb, ...blocks.slice(i + 1)]);
      setFocus({ id: nb.id, pos: 0 });
    } else {
      set(i, { type, text: menu ? "" : b.text });
      setFocus({ id: b.id, pos: 999 });
    }
    setMenu(null);
  }

  function onKey(i: number, e: KeyboardEvent<HTMLTextAreaElement>) {
    const b = blocks[i];
    const el = e.currentTarget;
    if (menu && menu.id === b.id) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setMi((x) => Math.min(x + 1, options.length - 1));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setMi((x) => Math.max(x - 1, 0));
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        if (options[mi]) turn(i, options[mi].id);
        return;
      }
      if (e.key === "Escape") {
        setMenu(null);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey && b.type !== "code") {
      e.preventDefault();
      const at = el.selectionStart;
      const listy = ["bullet", "number", "todo"].includes(b.type);
      if (listy && !b.text) {
        set(i, { type: "text" });
        return;
      }
      const nb = block(listy ? b.type : "text", b.text.slice(at));
      onChange([...blocks.slice(0, i), { ...b, text: b.text.slice(0, at) }, nb, ...blocks.slice(i + 1)]);
      setFocus({ id: nb.id, pos: 0 });
      return;
    }
    if (e.key === "Backspace" && el.selectionStart === 0 && el.selectionEnd === 0) {
      if (b.type !== "text") {
        e.preventDefault();
        set(i, { type: "text" });
        return;
      }
      if (i > 0) {
        e.preventDefault();
        const prev = blocks[i - 1];
        if (prev.type === "divider" || prev.type === "image") {
          onChange(blocks.filter((_, j) => j !== i - 1));
          return;
        }
        onChange([...blocks.slice(0, i - 1), { ...prev, text: prev.text + b.text }, ...blocks.slice(i + 1)]);
        setFocus({ id: prev.id, pos: prev.text.length });
      }
      return;
    }
    if (e.key === "ArrowUp" && el.selectionStart === 0 && i > 0) {
      e.preventDefault();
      setFocus({ id: blocks[i - 1].id, pos: 999 });
    }
    if (e.key === "ArrowDown" && el.selectionStart === el.value.length && i < blocks.length - 1) {
      e.preventDefault();
      setFocus({ id: blocks[i + 1].id, pos: 0 });
    }
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      const j = e.key === "ArrowUp" ? i - 1 : i + 1;
      if (j < 0 || j >= blocks.length) return;
      const n = [...blocks];
      [n[i], n[j]] = [n[j], n[i]];
      onChange(n);
      setFocus({ id: b.id, pos: el.selectionStart });
    }
  }

  function change(i: number, text: string) {
    const b = blocks[i];
    if (b.type === "text") {
      const s = shortcut(text);
      if (s) {
        if (s.type === "divider") turn(i, "divider");
        else set(i, s);
        return;
      }
    }
    if (text.startsWith("/") && b.text === "") {
      setMenu({ id: b.id, q: "" });
      setMi(0);
    }
    if (menu?.id === b.id) {
      if (!text.startsWith("/")) setMenu(null);
      else setMenu({ id: b.id, q: text.slice(1) });
    }
    set(i, { text });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      {blocks.map((b, i) => (
        <div
          key={b.id}
          className="pblock"
          style={{ position: "relative", display: "flex", gap: 10, alignItems: "flex-start" }}
        >
          <BlockMenu
            onTurn={(t) => turn(i, t)}
            onDelete={() => onChange(blocks.length > 1 ? blocks.filter((_, j) => j !== i) : [block()])}
            onMove={(d) => {
              const j = i + d;
              if (j < 0 || j >= blocks.length) return;
              const n = [...blocks];
              [n[i], n[j]] = [n[j], n[i]];
              onChange(n);
            }}
          />
          {b.type === "bullet" && <span style={{ ...STYLE.text, width: 16, flexShrink: 0 }}>•</span>}
          {b.type === "number" && (
            <span className="num" style={{ ...STYLE.text, width: 22, flexShrink: 0 }}>
              {numberOf(blocks, i)}.
            </span>
          )}
          {b.type === "todo" && (
            <input
              type="checkbox"
              checked={!!b.checked}
              onChange={(e) => set(i, { checked: e.target.checked })}
              style={{ marginTop: 8, width: 18, height: 18, accentColor: "#a996f7", flexShrink: 0 }}
              aria-label="Done"
            />
          )}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              opacity: b.type === "todo" && b.checked ? 0.5 : 1,
              textDecoration: b.type === "todo" && b.checked ? "line-through" : undefined,
            }}
          >
            {b.type === "divider" ? (
              <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "18px 0" }} />
            ) : b.type === "image" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {b.url && <img src={b.url} alt={b.text || ""} style={{ maxWidth: "100%", borderRadius: 8 }} />}
                <input
                  className="input"
                  placeholder="Paste an image link"
                  value={b.url ?? ""}
                  onChange={(e) => set(i, { url: e.target.value })}
                  aria-label="Image link"
                />
                <Area
                  b={b}
                  onChange={(t) => change(i, t)}
                  onKey={(e) => onKey(i, e)}
                  setRef={(el) => {
                    refs.current[b.id] = el;
                  }}
                  placeholder="Caption"
                />
              </div>
            ) : (
              <Area
                b={b}
                onChange={(t) => change(i, t)}
                onKey={(e) => onKey(i, e)}
                setRef={(el) => {
                  refs.current[b.id] = el;
                }}
                placeholder={
                  i === 0 && blocks.length === 1
                    ? "Start writing, or type / for headings, lists, to-dos…"
                    : b.type === "text"
                      ? ""
                      : TYPES.find((t) => t.id === b.type)?.name
                }
              />
            )}
            {menu?.id === b.id && options.length > 0 && (
              <div
                role="listbox"
                style={{
                  position: "absolute",
                  zIndex: 5,
                  top: "100%",
                  left: 30,
                  background: "var(--glass)",
                  border: "1px solid var(--line)",
                  borderRadius: 10,
                  padding: 6,
                  minWidth: 220,
                  boxShadow: "0 8px 24px rgba(10,10,10,0.06)",
                }}
              >
                {options.map((t, k) => (
                  <button
                    key={t.id}
                    type="button"
                    role="option"
                    aria-selected={k === mi}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      turn(i, t.id);
                    }}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      width: "100%",
                      padding: "8px 10px",
                      border: 0,
                      borderRadius: 6,
                      background: k === mi ? "var(--lilac-soft)" : "none",
                      fontSize: 14,
                      textAlign: "left",
                    }}
                  >
                    {t.name}
                    <span className="label">{t.hint}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ))}
      <button
        type="button"
        className="no-print"
        onClick={() => {
          const nb = block();
          onChange([...blocks, nb]);
          setFocus({ id: nb.id, pos: 0 });
        }}
        style={{
          border: 0,
          background: "none",
          textAlign: "left",
          padding: "14px 0 40px 34px",
          color: "var(--label)",
          fontSize: 14,
          cursor: "text",
        }}
      >
        Click to keep writing
      </button>
      <style>{`.pblock .bmenu { opacity: 0 } .pblock:hover .bmenu, .pblock:focus-within .bmenu { opacity: 1 } @media (hover: none) { .pblock .bmenu { opacity: 1 } }`}</style>
    </div>
  );
}

function BlockMenu({
  onTurn,
  onDelete,
  onMove,
}: {
  onTurn: (t: BlockType) => void;
  onDelete: () => void;
  onMove: (d: number) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="bmenu no-print" style={{ position: "relative", width: 24, flexShrink: 0, paddingTop: 6 }}>
      <button
        type="button"
        aria-label="Block options"
        onClick={() => setOpen(!open)}
        style={{ border: 0, background: "none", color: "var(--label)", fontSize: 14, padding: 2, cursor: "pointer" }}
      >
        ⋮⋮
      </button>
      {open && (
        <div
          style={{
            position: "absolute",
            zIndex: 6,
            top: 28,
            left: 0,
            background: "var(--glass)",
            border: "1px solid var(--line)",
            borderRadius: 10,
            padding: 6,
            minWidth: 190,
            boxShadow: "0 8px 24px rgba(10,10,10,0.06)",
          }}
          onMouseLeave={() => setOpen(false)}
        >
          {TYPES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                onTurn(t.id);
                setOpen(false);
              }}
              style={{
                display: "block",
                width: "100%",
                padding: "7px 10px",
                border: 0,
                background: "none",
                textAlign: "left",
                fontSize: 14,
              }}
            >
              {t.name}
            </button>
          ))}
          <hr style={{ border: 0, borderTop: "1px solid var(--hair)", margin: "4px 0" }} />
          <button
            type="button"
            onClick={() => {
              onMove(-1);
              setOpen(false);
            }}
            style={{
              display: "block",
              width: "100%",
              padding: "7px 10px",
              border: 0,
              background: "none",
              textAlign: "left",
              fontSize: 14,
            }}
          >
            Move up
          </button>
          <button
            type="button"
            onClick={() => {
              onMove(1);
              setOpen(false);
            }}
            style={{
              display: "block",
              width: "100%",
              padding: "7px 10px",
              border: 0,
              background: "none",
              textAlign: "left",
              fontSize: 14,
            }}
          >
            Move down
          </button>
          <button
            type="button"
            onClick={() => {
              onDelete();
              setOpen(false);
            }}
            style={{
              display: "block",
              width: "100%",
              padding: "7px 10px",
              border: 0,
              background: "none",
              textAlign: "left",
              fontSize: 14,
              color: "var(--danger)",
            }}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

/** Read-only rendering: shared links and print. */
export function PageView({ title, blocks }: { title: string; blocks: Block[] }) {
  return (
    <article style={{ maxWidth: 720, margin: "0 auto", display: "flex", flexDirection: "column", gap: 8 }}>
      {title && (
        <h1 style={{ margin: "0 0 18px", fontSize: 44, letterSpacing: "-0.035em", lineHeight: 1.05 }}>{title}</h1>
      )}
      {blocks.map((b, i) => {
        const s = {
          ...STYLE[b.type],
          margin: STYLE[b.type].marginTop ? `${STYLE[b.type].marginTop}px 0 0` : 0,
          whiteSpace: "pre-wrap" as const,
        };
        if (b.type === "divider")
          return <hr key={b.id} style={{ border: 0, borderTop: "1px solid var(--line)", margin: "18px 0" }} />;
        if (b.type === "image")
          return b.url ? (
            <figure key={b.id} style={{ margin: "10px 0" }}>
              <img src={b.url} alt={b.text} style={{ maxWidth: "100%", borderRadius: 8 }} />
              {b.text && <figcaption className="small">{b.text}</figcaption>}
            </figure>
          ) : null;
        const Tag = b.type === "h1" ? "h2" : b.type === "h2" ? "h3" : b.type === "h3" ? "h4" : "p";
        return (
          <div key={b.id} style={{ display: "flex", gap: 10 }}>
            {b.type === "bullet" && <span style={STYLE.text}>•</span>}
            {b.type === "number" && (
              <span className="num" style={STYLE.text}>
                {numberOf(blocks, i)}.
              </span>
            )}
            {b.type === "todo" && <span style={STYLE.text}>{b.checked ? "☑" : "☐"}</span>}
            <Tag style={{ ...s, flex: 1 }}>{b.text}</Tag>
          </div>
        );
      })}
    </article>
  );
}

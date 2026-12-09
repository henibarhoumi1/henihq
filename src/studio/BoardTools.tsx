import { useEffect, useRef, useState } from "react";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { ExcalidrawElementSkeleton } from "@excalidraw/excalidraw/data/transform";

// A whiteboard toolbar in the style of the big collaborative boards: a floating column on the left, sticky
// notes in a click, templates for the things you actually make, zoom at the bottom right.

type Insert = (sk: ExcalidrawElementSkeleton[], select?: boolean) => unknown;
type Tool =
  | "selection"
  | "hand"
  | "sticky"
  | "text"
  | "rectangle"
  | "ellipse"
  | "diamond"
  | "arrow"
  | "line"
  | "freedraw"
  | "eraser"
  | "frame"
  | "image";

// Sticky-note colours for what you draw on a board (Miro's set). They colour your content, not HQ itself.
const STICKY = [
  ["#fff9b1", "Yellow"],
  ["#f5d128", "Mustard"],
  ["#d5f692", "Lime"],
  ["#c9f2d4", "Mint"],
  ["#a6ccf5", "Blue"],
  ["#cbbef6", "Lilac"],
  ["#ffc6e2", "Pink"],
  ["#ffcea8", "Orange"],
  ["#ffffff", "White"],
  ["#1a1a1a", "Black"],
] as const;
const FONT = 6; // Nunito: clean and round

const I: Record<string, string> = {
  selection: "M5 3l13 8-6 1.5L9.5 19z",
  hand: "M8 12V6a1.5 1.5 0 0 1 3 0v5m0-6a1.5 1.5 0 0 1 3 0v6m0-4a1.5 1.5 0 0 1 3 0v6c0 4-2.5 7-6.5 7S6 18 5 15.5L3.5 12a1.5 1.5 0 0 1 2.6-1.4L8 13",
  sticky: "M5 4h14v10l-5 6H5zM14 20v-6h5",
  text: "M5 6V4h14v2M12 4v16M9 20h6",
  shapes: "M4 4h8v8H4zM17 9a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM8 15l4 6H4z",
  arrow: "M5 19L19 5M10 5h9v9",
  line: "M5 19L19 5",
  freedraw: "M4 18c3-6 5-9 7-9s1 6 3 6 3-4 6-8",
  eraser: "M7 19h12M5 15l8-8 5 5-6 6H8z",
  frame: "M7 3v18M17 3v18M3 7h18M3 17h18",
  image: "M4 5h16v14H4zM4 15l4.5-4.5 4 4 2.5-2.5L20 17M15.5 9.5h.01",
  templates: "M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z",
  rectangle: "M4 6h16v12H4z",
  ellipse: "M12 5c4.4 0 8 3.1 8 7s-3.6 7-8 7-8-3.1-8-7 3.6-7 8-7z",
  diamond: "M12 3l9 9-9 9-9-9z",
  minus: "M5 12h14",
  plus: "M12 5v14M5 12h14",
  fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
};
const Svg = ({ d, size = 20 }: { d: string; size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.7}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);

export function BoardTools({ api, insert }: { api: ExcalidrawImperativeAPI; insert: Insert }) {
  const [tool, setTool] = useState<Tool>("selection");
  const [pop, setPop] = useState<"" | "sticky" | "shapes" | "templates">("");
  const [color, setColor] = useState<string>(STICKY[0][0]);
  const [zoom, setZoom] = useState(100);
  const [hint, setHint] = useState("");
  const stickyArmed = useRef(false);

  // Keep the toolbar in step with Excalidraw (it switches back to select after most shapes).
  useEffect(() => {
    const off1 = api.onChange((_e, st) => {
      const t = st.activeTool.type as Tool;
      if (!stickyArmed.current) setTool(t === ("laser" as never) ? "selection" : t);
      setZoom(Math.round(st.zoom.value * 100));
    });
    return () => {
      off1();
    };
  }, [api]);

  // Place a sticky where you click.
  useEffect(() => {
    const el = document.querySelector(".board .excalidraw") as HTMLElement | null;
    if (!el) return;
    const down = (e: PointerEvent) => {
      if (!stickyArmed.current) return;
      if ((e.target as HTMLElement).closest(".board-tools, .board-zoom, .Island")) return;
      e.preventDefault();
      e.stopPropagation();
      const st = api.getAppState();
      const z = st.zoom.value;
      const x = (e.clientX - st.offsetLeft) / z - st.scrollX - 100,
        y = (e.clientY - st.offsetTop) / z - st.scrollY - 100;
      placeSticky(x, y);
      stickyArmed.current = false;
      setTool("selection");
      api.setActiveTool({ type: "selection" });
    };
    el.addEventListener("pointerdown", down, true);
    return () => el.removeEventListener("pointerdown", down, true);
  });  

  function placeSticky(x: number, y: number, c = color) {
    insert([
      {
        type: "rectangle",
        x,
        y,
        width: 200,
        height: 200,
        backgroundColor: c,
        strokeColor: "transparent",
        fillStyle: "solid",
        roughness: 0,
        roundness: { type: 3 },
        strokeWidth: 1,
        label: {
          text: " ",
          fontSize: 20,
          fontFamily: FONT,
          textAlign: "left",
          verticalAlign: "top",
          strokeColor: c === "#1a1a1a" ? "#ffffff" : "#1a1a1a",
        },
      } as ExcalidrawElementSkeleton,
    ]);
    setHint("Sticky added. Press Enter to write on it.");
    setTimeout(() => setHint(""), 2600);
  }
  const center = () => {
    const st = api.getAppState();
    return { x: st.width / 2 / st.zoom.value - st.scrollX, y: st.height / 2 / st.zoom.value - st.scrollY };
  };
  function pick(t: Tool) {
    setPop("");
    if (t === "sticky") {
      stickyArmed.current = true;
      setTool("sticky");
      api.setActiveTool({ type: "hand" });
      setHint("Click on the board to place the sticky");
      return;
    }
    stickyArmed.current = false;
    setHint("");
    setTool(t);
    api.setActiveTool({ type: t });
  }
  const setZ = (z: number) => {
    const st = api.getAppState();
    const nz = Math.min(4, Math.max(0.1, z));
    const c = center();
    api.updateScene({
      appState: {
        zoom: { value: nz as never },
        scrollX: st.width / 2 / nz - c.x,
        scrollY: st.height / 2 / nz - c.y,
      } as never,
    });
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (
        t.tagName === "TEXTAREA" ||
        t.tagName === "INPUT" ||
        t.isContentEditable ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return;
      if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        pick("sticky");
      }
      if (e.key === "Escape") {
        stickyArmed.current = false;
        setPop("");
        setHint("");
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const btn = (t: Tool | "shapes" | "templates", label: string, key?: string, onClick?: () => void) => {
    const on = t === tool || (t === "shapes" && ["rectangle", "ellipse", "diamond"].includes(tool));
    return (
      <button
        type="button"
        className={"bt" + (on ? " on" : "")}
        onClick={onClick ?? (() => pick(t as Tool))}
        title={key ? `${label}  ${key}` : label}
        aria-label={label}
        aria-pressed={on}
      >
        <Svg d={I[t === "shapes" && ["ellipse", "diamond"].includes(tool) ? tool : t]} />
      </button>
    );
  };

  const T = templates(insert, center);
  return (
    <>
      <div className="board-tools" role="toolbar" aria-label="Board tools">
        {btn("selection", "Select", "V")}
        {btn("hand", "Move the board", "H")}
        <span className="bt-sep" />
        <button
          type="button"
          className={"bt" + (tool === "sticky" ? " on" : "")}
          title="Sticky note  N"
          aria-label="Sticky note"
          onClick={() => (pop === "sticky" ? pick("sticky") : setPop("sticky"))}
        >
          <Svg d={I.sticky} />
          <i className="bt-dot" style={{ background: color }} />
        </button>
        {btn("text", "Text", "T")}
        {btn("shapes", "Shapes", "R", () => setPop(pop === "shapes" ? "" : "shapes"))}
        {btn("arrow", "Connector", "A")}
        {btn("freedraw", "Pen", "P")}
        {btn("frame", "Frame", "F")}
        {btn("image", "Image", "")}
        {btn("eraser", "Eraser", "E")}
        <span className="bt-sep" />
        {btn("templates", "Templates", "", () => setPop(pop === "templates" ? "" : "templates"))}
      </div>

      {pop === "sticky" && (
        <div className="board-pop" style={{ top: 132 }}>
          <div className="bp-title">Sticky notes</div>
          <div className="sticky-grid">
            {STICKY.map(([c, n]) => (
              <button
                key={c}
                type="button"
                title={n}
                aria-label={n}
                className={"sw" + (c === color ? " on" : "")}
                style={{ background: c }}
                onClick={() => {
                  setColor(c);
                  pick("sticky");
                }}
              />
            ))}
          </div>
          <button
            type="button"
            className="bp-row"
            onClick={() => {
              const c = center();
              placeSticky(c.x - 100, c.y - 100);
              setPop("");
            }}
          >
            Add one in the middle
          </button>
          <button
            type="button"
            className="bp-row"
            onClick={() => {
              const c = center();
              STICKY.slice(0, 4).forEach(([col], i) => placeSticky(c.x - 440 + i * 220, c.y - 100, col));
              setPop("");
            }}
          >
            Add a row of four
          </button>
        </div>
      )}
      {pop === "shapes" && (
        <div className="board-pop" style={{ top: 212 }}>
          <div className="bp-title">Shapes</div>
          <div style={{ display: "flex", gap: 6 }}>
            {(["rectangle", "ellipse", "diamond"] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={"bt" + (tool === t ? " on" : "")}
                onClick={() => pick(t)}
                aria-label={t}
              >
                <Svg d={I[t]} />
              </button>
            ))}
            {btn("line", "Line", "L")}
          </div>
        </div>
      )}
      {pop === "templates" && (
        <div className="board-pop wide" style={{ top: 300 }}>
          <div className="bp-title">Templates</div>
          {T.map((t) => (
            <button
              key={t.name}
              type="button"
              className="bp-row"
              onClick={() => {
                t.make();
                setPop("");
                api.scrollToContent(undefined, { fitToViewport: false, animate: true });
              }}
            >
              <b>{t.name}</b>
              <span>{t.what}</span>
            </button>
          ))}
        </div>
      )}

      <div className="board-zoom">
        <button type="button" onClick={() => setZ(zoom / 100 / 1.2)} aria-label="Zoom out">
          <Svg d={I.minus} size={18} />
        </button>
        <button type="button" className="zv" onClick={() => setZ(1)} title="Back to 100%">
          {zoom}%
        </button>
        <button type="button" onClick={() => setZ((zoom / 100) * 1.2)} aria-label="Zoom in">
          <Svg d={I.plus} size={18} />
        </button>
        <span className="bt-sep v" />
        <button
          type="button"
          onClick={() =>
            api.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.85, animate: true })
          }
          aria-label="Fit everything"
          title="Fit everything"
        >
          <Svg d={I.fit} size={18} />
        </button>
      </div>
      {hint && <div className="board-hint">{hint}</div>}
    </>
  );
}

/** Starting points for the work you do: production planning, ideas, decisions. */
function templates(insert: Insert, center: () => { x: number; y: number }) {
  const txt = (text: string, x: number, y: number, size = 24, bold = true): ExcalidrawElementSkeleton =>
    ({
      type: "text",
      text,
      x,
      y,
      fontSize: size,
      fontFamily: FONT,
      strokeColor: "#1a1a1a",
      ...(bold ? {} : {}),
    }) as ExcalidrawElementSkeleton;
  const box = (
    x: number,
    y: number,
    w: number,
    h: number,
    bg = "#ffffff",
    label = "",
    stroke = "#e1e1e6",
  ): ExcalidrawElementSkeleton =>
    ({
      type: "rectangle",
      x,
      y,
      width: w,
      height: h,
      backgroundColor: bg,
      fillStyle: "solid",
      strokeColor: stroke,
      strokeWidth: 1,
      roughness: 0,
      roundness: { type: 3 },
      ...(label
        ? {
            label: {
              text: label,
              fontSize: 20,
              fontFamily: FONT,
              textAlign: "left",
              verticalAlign: "top",
              strokeColor: "#1a1a1a",
            },
          }
        : {}),
    }) as ExcalidrawElementSkeleton;
  const sticky = (x: number, y: number, text: string, bg = "#fff9b1") => box(x, y, 180, 180, bg, text, "transparent");
  return [
    {
      name: "Kanban",
      what: "To do · Doing · Done",
      make() {
        const c = center();
        const x0 = c.x - 540,
          y0 = c.y - 300;
        insert(
          ["To do", "Doing", "Done"].flatMap((h, i) => [
            box(x0 + i * 370, y0, 340, 640, "#f4f4f6"),
            txt(h, x0 + i * 370 + 24, y0 + 22),
            sticky(
              x0 + i * 370 + 80,
              y0 + 90,
              i === 0 ? "Idea" : i === 1 ? "In progress" : "Shipped",
              ["#fff9b1", "#a6ccf5", "#c9f2d4"][i],
            ),
          ]),
        );
      },
    },
    {
      name: "Storyboard",
      what: "Six 16:9 frames with notes",
      make() {
        const c = center();
        const x0 = c.x - 600,
          y0 = c.y - 330;
        insert(
          Array.from({ length: 6 }, (_, i) => {
            const x = x0 + (i % 3) * 420,
              y = y0 + Math.floor(i / 3) * 360;
            return [
              box(x, y, 384, 216, "#ffffff", "", "#1a1a1a"),
              txt(`Shot ${i + 1}`, x, y + 228, 18),
              txt("Action · camera · sound", x, y + 256, 16, false),
            ];
          }).flat(),
        );
      },
    },
    {
      name: "Shoot plan",
      what: "Pre · Production · Post",
      make() {
        const c = center();
        const x0 = c.x - 560,
          y0 = c.y - 280;
        const cols = [
          ["Pre-production", ["Brief", "Moodboard", "Casting", "Locations", "Schedule"]],
          ["Production", ["Call sheet", "Gear list", "Shot list", "Crew"]],
          ["Post", ["Selects", "Edit v1", "Colour", "Sound", "Delivery"]],
        ] as const;
        insert(
          cols.flatMap(([h, items], i) => [
            box(x0 + i * 380, y0, 350, 600, "#f4f4f6"),
            txt(h, x0 + i * 380 + 24, y0 + 20),
            ...items.map((t, j) =>
              box(x0 + i * 380 + 24, y0 + 80 + j * 96, 302, 80, ["#cbbef6", "#ffcea8", "#c9f2d4"][i], t, "transparent"),
            ),
          ]),
        );
      },
    },
    {
      name: "Moodboard",
      what: "A grid to drop images into",
      make() {
        const c = center();
        const x0 = c.x - 520,
          y0 = c.y - 340;
        insert([
          txt("Moodboard", x0, y0 - 60, 36),
          ...Array.from({ length: 8 }, (_, i) =>
            box(
              x0 + (i % 4) * 270,
              y0 + Math.floor(i / 4) * 350,
              250,
              330,
              "#f4f4f6",
              i === 0 ? "Drop images here" : "",
              "#e1e1e6",
            ),
          ),
        ]);
      },
    },
    {
      name: "Mind map",
      what: "One idea, branches around it",
      make() {
        const c = center();
        const center0 = {
          type: "ellipse",
          x: c.x - 130,
          y: c.y - 60,
          width: 260,
          height: 120,
          backgroundColor: "#cbbef6",
          fillStyle: "solid",
          strokeColor: "transparent",
          roughness: 0,
          label: { text: "Main idea", fontSize: 28, fontFamily: FONT },
        } as ExcalidrawElementSkeleton;
        const pts = [
          [-420, -220],
          [420, -220],
          [-420, 220],
          [420, 220],
        ];
        insert([
          center0,
          ...pts.flatMap(([dx, dy], i) => [
            sticky(c.x + dx - 90, c.y + dy - 90, `Branch ${i + 1}`, ["#fff9b1", "#a6ccf5", "#c9f2d4", "#ffc6e2"][i]),
            {
              type: "arrow",
              x: c.x + Math.sign(dx) * 130,
              y: c.y + Math.sign(dy) * 30,
              points: [
                [0, 0],
                [dx - Math.sign(dx) * 220, dy - Math.sign(dy) * 120],
              ],
              strokeColor: "#1a1a1a",
              roughness: 0,
              endArrowhead: null,
            } as unknown as ExcalidrawElementSkeleton,
          ]),
        ]);
      },
    },
    {
      name: "Decision",
      what: "Options, pros, cons, verdict",
      make() {
        const c = center();
        const x0 = c.x - 520,
          y0 = c.y - 260;
        insert([
          txt("Decision: …", x0, y0 - 60, 34),
          ...["Option A", "Option B", "Option C"].flatMap((o, i) => [
            box(x0 + i * 360, y0, 330, 420, "#f4f4f6"),
            txt(o, x0 + i * 360 + 20, y0 + 18, 24),
            sticky(x0 + i * 360 + 20, y0 + 70, "Pros", "#c9f2d4"),
            sticky(x0 + i * 360 + 20, y0 + 230, "Cons", "#ffc6e2"),
          ]),
          box(x0, y0 + 450, 1050, 100, "#fff9b1", "Verdict and why", "transparent"),
        ]);
      },
    },
    {
      name: "Retro",
      what: "Went well · To improve · Next",
      make() {
        const c = center();
        const x0 = c.x - 540,
          y0 = c.y - 260;
        insert(
          ["Went well", "To improve", "Next time"].flatMap((h, i) => [
            box(x0 + i * 370, y0, 340, 520, "#f4f4f6"),
            txt(h, x0 + i * 370 + 24, y0 + 22),
            sticky(x0 + i * 370 + 80, y0 + 90, "", ["#c9f2d4", "#ffcea8", "#a6ccf5"][i]),
          ]),
        );
      },
    },
  ];
}

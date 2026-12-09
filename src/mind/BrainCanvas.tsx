import { BG, PASTEL } from "@/lib/palette";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { Cluster, GEdge, GNode } from "./graph";

// The Brain, drawn on a canvas so thousands of points stay smooth.
// Trackpad: two fingers scroll to move around, pinch to zoom (toward the pointer). Mouse: drag the background
// to move, wheel to zoom with ⌘/Ctrl. Touch: drag and pinch. Double-click a point to dive in, the background
// to see everything. Keys: arrows move, + and − zoom, F fits, Esc lets go.

export const KIND_COLOR: Record<string, string> = {
  idea: PASTEL[0],
  thought: PASTEL[3],
  decision: PASTEL[2],
  goal: PASTEL[1],
  dream: PASTEL[4],
  journal: PASTEL[5],
  person: "#ffffff",
};
type P = { x: number; y: number };
export interface BrainHandle {
  flyTo: (id: string, zoom?: number) => void;
  fit: () => void;
  flyToPoint: (p: P, k: number) => void;
  zoomBy: (f: number) => void;
}
interface Props {
  nodes: GNode[];
  edges: GEdge[];
  pos: Map<string, P>;
  clusters: Cluster[];
  selected: string | null;
  suggestions: string[];
  dim: (id: string) => boolean;
  onSelect: (id: string | null) => void;
  onHover?: (id: string | null) => void;
  showHalos: boolean;
  lanes?: { t0: number; t1: number; W: number; laneH: number; count: number } | null;
}

const ease = (t: number) => 1 - Math.pow(1 - t, 3);
const radius = (n: GNode) => 4.5 + Math.sqrt(n.deg) * 2.8 + (n.kind === "person" ? 1 : 0);

function sprite(color: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 96;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  grd.addColorStop(0, color + "88");
  grd.addColorStop(0.35, color + "33");
  grd.addColorStop(1, color + "00");
  g.fillStyle = grd;
  g.fillRect(0, 0, 96, 96);
  return c;
}

export const BrainCanvas = forwardRef<BrainHandle, Props>(function BrainCanvas(props, ref) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const S = useRef({
    cam: { x: 0, y: 0, k: 1 },
    w: 800,
    h: 600,
    dpr: 1,
    cur: new Map<string, P>(),
    from: new Map<string, P>(),
    layoutT: 1,
    layoutStart: 0,
    camTween: null as null | {
      from: { x: number; y: number; k: number };
      to: { x: number; y: number; k: number };
      start: number;
      dur: number;
    },
    vel: { x: 0, y: 0 },
    hover: null as string | null,
    raf: 0,
    dirty: true,
    fitted: false,
    pointers: new Map<number, P>(),
    drag: null as null | { kind: "pan" | "node"; id?: string; moved: number; last: P; t: number; start: P },
    pinch: null as null | { d: number; k: number; mid: P },
    sprites: {} as Record<string, HTMLCanvasElement>,
    props,
  });
  S.current.props = props;

  const world = (sx: number, sy: number) => {
    const { cam, w, h } = S.current;
    return { x: (sx - w / 2) / cam.k + cam.x, y: (sy - h / 2) / cam.k + cam.y };
  };
  const screen = (p: P) => {
    const { cam, w, h } = S.current;
    return { x: (p.x - cam.x) * cam.k + w / 2, y: (p.y - cam.y) * cam.k + h / 2 };
  };
  const kick = () => {
    const s = S.current;
    s.dirty = true;
    if (!s.raf) s.raf = requestAnimationFrame(frame);
  };

  function bounds(ids?: Set<string>) {
    const s = S.current;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const n of s.props.nodes) {
      if (ids && !ids.has(n.id)) continue;
      const p = s.props.pos.get(n.id);
      if (!p) continue;
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    if (!Number.isFinite(x0)) return { x: 0, y: 0, k: 1 };
    const pad = 70,
      k = Math.min(
        2.4,
        Math.max(0.08, Math.min((s.w - pad * 2) / Math.max(1, x1 - x0), (s.h - pad * 2) / Math.max(1, y1 - y0))),
      );
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, k };
  }
  function tweenTo(to: { x: number; y: number; k: number }, dur = 650) {
    const s = S.current;
    s.vel = { x: 0, y: 0 };
    s.camTween = { from: { ...s.cam }, to, start: performance.now(), dur };
    kick();
  }
  function zoomAt(f: number, sx: number, sy: number) {
    const s = S.current;
    const before = world(sx, sy);
    s.cam.k = Math.min(6, Math.max(0.06, s.cam.k * f));
    const after = world(sx, sy);
    s.cam.x += before.x - after.x;
    s.cam.y += before.y - after.y;
    s.camTween = null;
    kick();
  }

  useImperativeHandle(ref, () => ({
    flyTo(id, zoom) {
      const s = S.current;
      const p = s.props.pos.get(id);
      if (!p) return;
      const near = new Set([id]);
      for (const e of s.props.edges) {
        if (e.s === id) near.add(e.t);
        if (e.t === id) near.add(e.s);
      }
      const b = near.size > 1 ? bounds(near) : { ...p, k: 1.8 };
      tweenTo({ x: p.x, y: p.y, k: zoom ?? Math.min(2.2, Math.max(1.1, b.k)) });
    },
    fit() {
      tweenTo(bounds());
    },
    flyToPoint(p, k) {
      tweenTo({ ...p, k });
    },
    zoomBy(f) {
      const s = S.current;
      tweenTo({ ...s.cam, k: Math.min(6, Math.max(0.06, s.cam.k * f)) }, 300);
    },
  }));

  // New layout: glide every point from where it is to where it goes.
  useEffect(() => {
    const s = S.current;
    s.from = new Map(props.nodes.map((n) => [n.id, s.cur.get(n.id) ?? props.pos.get(n.id) ?? { x: 0, y: 0 }]));
    s.layoutStart = performance.now();
    s.layoutT = s.cur.size ? 0 : 1;
    if (!s.cur.size) s.cur = new Map(props.pos);
    if (!s.fitted && props.nodes.length) {
      s.fitted = true;
      s.cam = bounds();
      s.cam.k *= 0.6;
      tweenTo(bounds(), 1100);
    }
    kick();
  }, [props.pos]);  
  useEffect(() => {
    kick();
  }, [props.selected, props.suggestions, props.dim, props.showHalos, props.clusters]);  

  function frame(now: number) {
    const s = S.current;
    s.raf = 0;
    let busy = false;
    if (s.layoutT < 1) {
      s.layoutT = Math.min(1, (now - s.layoutStart) / 800);
      const e = ease(s.layoutT);
      for (const n of s.props.nodes) {
        const a = s.from.get(n.id),
          b = s.props.pos.get(n.id);
        if (a && b) s.cur.set(n.id, { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e });
      }
      busy = true;
    }
    if (s.camTween) {
      const t = Math.min(1, (now - s.camTween.start) / s.camTween.dur),
        e = ease(t),
        { from, to } = s.camTween;
      const k = from.k * Math.pow(to.k / from.k, e);
      s.cam = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, k };
      if (t >= 1) s.camTween = null;
      busy = true;
    }
    if (!s.drag && (Math.abs(s.vel.x) > 0.02 || Math.abs(s.vel.y) > 0.02)) {
      s.cam.x -= (s.vel.x / s.cam.k) * 16;
      s.cam.y -= (s.vel.y / s.cam.k) * 16;
      s.vel.x *= 0.92;
      s.vel.y *= 0.92;
      busy = true;
    }
    if (s.dirty || busy) draw();
    s.dirty = false;
    if (busy) s.raf = requestAnimationFrame(frame);
  }

  function draw() {
    const s = S.current;
    const c = cv.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    const { w, h, dpr, cam } = s;
    const P = s.props;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const focus = P.selected ?? s.hover;
    const near = new Set<string>();
    if (focus) {
      near.add(focus);
      for (const e of P.edges) {
        if (e.s === focus) near.add(e.t);
        if (e.t === focus) near.add(e.s);
      }
    }

    // Dot grid that moves with the map, for a sense of place.
    const step = 80 * cam.k;
    if (step > 18) {
      g.fillStyle = "rgba(255,255,255,0.05)";
      const ox = (((w / 2 - cam.x * cam.k) % step) + step) % step,
        oy = (((h / 2 - cam.y * cam.k) % step) + step) % step;
      for (let x = ox; x < w; x += step) for (let y = oy; y < h; y += step) g.fillRect(x, y, 1.5, 1.5);
    }
    // Timeline lanes and months.
    if (P.lanes) {
      const L = P.lanes;
      for (let i = 0; i < L.count; i++) {
        const y = screen({ x: 0, y: (i - (L.count - 1) / 2) * L.laneH }).y;
        g.strokeStyle = "rgba(255,255,255,0.05)";
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(w, y);
        g.stroke();
      }
      if (L.t1 > L.t0) {
        const d0 = new Date(L.t0);
        const cur = new Date(d0.getFullYear(), d0.getMonth() + 1, 1);
        g.font = "600 11px -apple-system, system-ui, sans-serif";
        g.fillStyle = "rgba(216,207,253,0.8)";
        g.textAlign = "center";
        let i = 0;
        while (cur.getTime() < L.t1 && i++ < 240) {
          const x = screen({ x: ((cur.getTime() - L.t0) / (L.t1 - L.t0) - 0.5) * L.W, y: 0 }).x;
          if (x > 0 && x < w) {
            g.fillStyle = "rgba(255,255,255,0.06)";
            g.fillRect(x, 0, 1, h);
            if (cam.k > 0.35 || cur.getMonth() === 0) {
              g.fillStyle = "rgba(216,207,253,0.85)";
              g.fillText(
                cur.toLocaleDateString("en-GB", { month: "short", year: cur.getMonth() === 0 ? "numeric" : undefined }),
                x,
                18,
              );
            }
          }
          cur.setMonth(cur.getMonth() + (cam.k < 0.25 ? 3 : 1));
        }
      }
    }
    // Theme halos: soft islands behind each group.
    if (P.showHalos && !P.lanes)
      for (const cl of P.clusters) {
        const sp = screen(cl),
          r = cl.r * cam.k * 1.05;
        if (sp.x + r < 0 || sp.x - r > w || sp.y + r < 0 || sp.y - r > h) continue;
        const col = PASTEL[cl.id % PASTEL.length];
        const grd = g.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, r);
        grd.addColorStop(0, col + "1c");
        grd.addColorStop(0.7, col + "0d");
        grd.addColorStop(1, col + "00");
        g.fillStyle = grd;
        g.beginPath();
        g.arc(sp.x, sp.y, r, 0, Math.PI * 2);
        g.fill();
      }

    // Lines: quiet ones in one pass, then the lit ones.
    const pt = (id: string) => s.cur.get(id);
    const curve = (a: P, b: P) => {
      const A = screen(a),
        B = screen(b);
      const mx = (A.x + B.x) / 2,
        my = (A.y + B.y) / 2;
      const dx = B.x - A.x,
        dy = B.y - A.y;
      g.moveTo(A.x, A.y);
      g.quadraticCurveTo(mx - dy * 0.12, my + dx * 0.12, B.x, B.y);
    };
    g.lineWidth = 1;
    g.strokeStyle = focus ? "rgba(255,255,255,0.05)" : "rgba(220,212,255,0.16)";
    g.beginPath();
    for (const e of P.edges) {
      if (focus && near.has(e.s) && near.has(e.t) && (e.s === focus || e.t === focus)) continue;
      const a = pt(e.s),
        b = pt(e.t);
      if (a && b && !(P.dim(e.s) && P.dim(e.t))) curve(a, b);
    }
    g.stroke();
    if (focus) {
      g.lineWidth = 1.6;
      g.strokeStyle = "rgba(255,255,255,0.75)";
      g.beginPath();
      for (const e of P.edges)
        if (e.s === focus || e.t === focus) {
          const a = pt(e.s),
            b = pt(e.t);
          if (a && b) curve(a, b);
        }
      g.stroke();
    }
    if (P.selected && P.suggestions.length) {
      g.setLineDash([5, 5]);
      g.lineWidth = 1.4;
      g.strokeStyle = "#a996f7"; // --violet (the canvas needs the real colour)
      g.beginPath();
      for (const id of P.suggestions) {
        const a = pt(P.selected),
          b = pt(id);
        if (a && b) curve(a, b);
      }
      g.stroke();
      g.setLineDash([]);
    }

    // Points.
    const labels: { n: GNode; x: number; y: number; r: number; pri: number }[] = [];
    for (const n of P.nodes) {
      const p = pt(n.id);
      if (!p) continue;
      const sp = screen(p);
      const r = Math.max(2.2, radius(n) * Math.min(1.6, Math.max(0.55, cam.k)));
      if (sp.x < -40 || sp.x > w + 40 || sp.y < -40 || sp.y > h + 40) continue;
      const dimmed = P.dim(n.id) || (focus && !near.has(n.id) && !P.suggestions.includes(n.id));
      const col = KIND_COLOR[n.kind] ?? "#fff";
      g.globalAlpha = dimmed ? 0.16 : 1;
      if (!dimmed && (n.deg >= 3 || near.has(n.id))) {
        const sp2 = (s.sprites[col] ??= sprite(col));
        const gr = r * (near.has(n.id) && n.id === focus ? 6 : 4);
        g.drawImage(sp2, sp.x - gr, sp.y - gr, gr * 2, gr * 2);
      }
      g.fillStyle = col;
      g.beginPath();
      if (n.kind === "decision") {
        g.save();
        g.translate(sp.x, sp.y);
        g.rotate(Math.PI / 4);
        g.rect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7);
        g.restore();
      } else if (n.kind === "person") {
        g.roundRect?.(sp.x - r, sp.y - r, r * 2, r * 2, r * 0.45) ?? g.rect(sp.x - r, sp.y - r, r * 2, r * 2);
      } else g.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      g.fill();
      if (n.kind === "dream") {
        g.strokeStyle = BG;
        g.lineWidth = 1.2;
        g.beginPath();
        g.arc(sp.x, sp.y, r * 0.45, 0, Math.PI * 2);
        g.stroke();
      }
      if (n.id === P.selected) {
        g.strokeStyle = "#fff";
        g.lineWidth = 2;
        g.beginPath();
        g.arc(sp.x, sp.y, r + 5, 0, Math.PI * 2);
        g.stroke();
      }
      g.globalAlpha = 1;
      if (!dimmed)
        labels.push({
          n,
          x: sp.x,
          y: sp.y,
          r,
          pri: n.id === focus ? 1e6 : near.has(n.id) ? 1e5 + n.deg : n.deg * 10 + (n.kind === "person" ? 5 : 0),
        });
    }

    // Labels: the important first, none on top of another; more appear as you zoom in.
    labels.sort((a, b) => b.pri - a.pri);
    const taken: [number, number, number, number][] = [];
    const max = cam.k > 1.6 ? 400 : cam.k > 0.9 ? 120 : cam.k > 0.5 ? 40 : 14;
    g.textAlign = "center";
    g.textBaseline = "top";
    let shown = 0;
    for (const l of labels) {
      if (shown >= max && l.pri < 1e5) break;
      const big = l.pri >= 1e6;
      g.font = `${big ? 650 : 500} ${big ? 14 : 12}px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif`;
      const t = l.n.text.length > 34 ? l.n.text.slice(0, 33) + "…" : l.n.text;
      const tw = g.measureText(t).width;
      const box: [number, number, number, number] = [l.x - tw / 2 - 4, l.y + l.r + 4, tw + 8, big ? 19 : 16];
      if (
        !big &&
        taken.some(
          (b) => box[0] < b[0] + b[2] && box[0] + box[2] > b[0] && box[1] < b[1] + b[3] && box[1] + box[3] > b[1],
        )
      )
        continue;
      taken.push(box);
      shown++;
      g.fillStyle = "rgba(7,6,10,0.72)";
      g.beginPath();
      g.roundRect?.(box[0], box[1], box[2], box[3], 5) ?? g.rect(box[0], box[1], box[2], box[3]);
      g.fill();
      g.fillStyle = big ? "#fff" : "rgba(255,255,255,0.92)";
      g.fillText(t, l.x, box[1] + 2);
    }
    // Theme names, when zoomed out.
    if (P.showHalos && !P.lanes && cam.k < 0.95) {
      g.font = `700 ${Math.round(13 + (0.95 - cam.k) * 10)}px -apple-system, system-ui, sans-serif`;
      g.textBaseline = "middle";
      for (const cl of P.clusters.slice(0, 14)) {
        const sp = screen(cl);
        g.fillStyle = "rgba(255,255,255,0.88)";
        g.fillText(cl.name, sp.x, sp.y - cl.r * cam.k * 0.85);
      }
    }
    // Minimap.
    if (P.nodes.length > 12 && w > 520) {
      const mw = 150,
        mh = 100,
        mx = w - mw - 12,
        my = h - mh - 12;
      const b = bounds();
      const kk = Math.min(mw / Math.max(1, s.w / b.k), mh / Math.max(1, s.h / b.k)) * 0.9;
      g.fillStyle = "rgba(20,18,28,0.82)";
      g.strokeStyle = "rgba(255,255,255,0.12)";
      g.beginPath();
      g.roundRect?.(mx, my, mw, mh, 10) ?? g.rect(mx, my, mw, mh);
      g.fill();
      g.stroke();
      const m = (p: P) => ({ x: mx + mw / 2 + (p.x - b.x) * kk, y: my + mh / 2 + (p.y - b.y) * kk });
      for (const n of P.nodes) {
        const p = pt(n.id);
        if (!p) continue;
        const q = m(p);
        g.fillStyle = KIND_COLOR[n.kind] ?? "#fff";
        g.fillRect(q.x - 1, q.y - 1, 2, 2);
      }
      const tl = m(world(0, 0)),
        br = m(world(w, h));
      g.strokeStyle = PASTEL[0];
      g.lineWidth = 1.2;
      g.strokeRect(
        Math.max(mx, tl.x),
        Math.max(my, tl.y),
        Math.min(mx + mw, br.x) - Math.max(mx, tl.x),
        Math.min(my + mh, br.y) - Math.max(my, tl.y),
      );
      (s as unknown as { mini: unknown }).mini = { mx, my, mw, mh, b, kk };
    }
  }

  function hit(sx: number, sy: number): string | null {
    const s = S.current;
    let best: string | null = null,
      bd = Infinity;
    for (const n of s.props.nodes) {
      if (s.props.dim(n.id)) continue;
      const p = s.cur.get(n.id);
      if (!p) continue;
      const sp = screen(p);
      const r = Math.max(2.2, radius(n) * Math.min(1.6, Math.max(0.55, s.cam.k))) + 7;
      const d = Math.hypot(sp.x - sx, sp.y - sy);
      if (d < r && d < bd) {
        bd = d;
        best = n.id;
      }
    }
    return best;
  }
  function inMini(sx: number, sy: number) {
    const m = (S.current as unknown as { mini?: { mx: number; my: number; mw: number; mh: number; b: P; kk: number } })
      .mini;
    if (!m || sx < m.mx || sy < m.my || sx > m.mx + m.mw || sy > m.my + m.mh) return null;
    return { x: m.b.x + (sx - m.mx - m.mw / 2) / m.kk, y: m.b.y + (sy - m.my - m.mh / 2) / m.kk };
  }

  useEffect(() => {
    const el = cv.current!,
      box = wrap.current!;
    const s = S.current;
    const resize = () => {
      const r = box.getBoundingClientRect();
      s.w = r.width;
      s.h = r.height;
      s.dpr = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(r.width * s.dpr);
      el.height = Math.round(r.height * s.dpr);
      el.style.width = r.width + "px";
      el.style.height = r.height + "px";
      if (!(s as unknown as { sized?: boolean }).sized && r.width > 0) {
        (s as unknown as { sized?: boolean }).sized = true;
        if (s.fitted) {
          const b = bounds();
          s.cam = { ...b, k: b.k * 0.6 };
          tweenTo(b, 1100);
        }
      }
      kick();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(box);
    resize();
    const local = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e);
      if (e.ctrlKey || e.metaKey)
        zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0125)), p.x, p.y); // trackpad pinch arrives as ctrl+wheel
      else if (e.deltaMode === 1)
        zoomAt(Math.exp(-e.deltaY * 0.05), p.x, p.y); // a mouse wheel that scrolls by lines
      else {
        s.cam.x += e.deltaX / s.cam.k;
        s.cam.y += e.deltaY / s.cam.k;
        s.camTween = null;
        s.vel = { x: 0, y: 0 };
        kick();
      }
    };
    let gs = 1;
    const gStart = (e: Event) => {
      e.preventDefault();
      gs = 1;
    };
    const gChange = (e: Event) => {
      e.preventDefault();
      const ge = e as unknown as { scale: number; clientX: number; clientY: number };
      const p = local(ge);
      zoomAt(ge.scale / gs, p.x, p.y);
      gs = ge.scale;
    };
    const down = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      const p = local(e);
      s.pointers.set(e.pointerId, p);
      if (s.pointers.size === 2) {
        const [a, b] = [...s.pointers.values()];
        s.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: s.cam.k, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
        s.drag = null;
        return;
      }
      const mini = inMini(p.x, p.y);
      if (mini) {
        tweenTo({ ...mini, k: s.cam.k }, 400);
        return;
      }
      const id = hit(p.x, p.y);
      s.drag = { kind: id ? "node" : "pan", id: id ?? undefined, moved: 0, last: p, t: performance.now(), start: p };
      s.vel = { x: 0, y: 0 };
      s.camTween = null;
    };
    const move = (e: PointerEvent) => {
      const p = local(e);
      if (s.pointers.has(e.pointerId)) s.pointers.set(e.pointerId, p);
      if (s.pinch && s.pointers.size === 2) {
        const [a, b] = [...s.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        zoomAt((s.pinch.k * d) / s.pinch.d / s.cam.k, mid.x, mid.y);
        s.cam.x -= (mid.x - s.pinch.mid.x) / s.cam.k;
        s.cam.y -= (mid.y - s.pinch.mid.y) / s.cam.k;
        s.pinch.mid = mid;
        kick();
        return;
      }
      if (s.drag) {
        const dx = p.x - s.drag.last.x,
          dy = p.y - s.drag.last.y;
        s.drag.moved += Math.abs(dx) + Math.abs(dy);
        const now = performance.now(),
          dt = Math.max(1, now - s.drag.t);
        if (s.drag.kind === "pan") {
          s.cam.x -= dx / s.cam.k;
          s.cam.y -= dy / s.cam.k;
          s.vel = { x: (dx / dt) * 16 * 0.06, y: (dy / dt) * 16 * 0.06 };
        } else if (s.drag.id && s.drag.moved > 4) {
          const wp = world(p.x, p.y);
          s.cur.set(s.drag.id, wp);
          s.props.pos.set(s.drag.id, wp);
        }
        s.drag.last = p;
        s.drag.t = now;
        kick();
        return;
      }
      const id = hit(p.x, p.y);
      if (id !== s.hover) {
        s.hover = id;
        el.style.cursor = id ? "pointer" : "grab";
        s.props.onHover?.(id);
        kick();
      }
    };
    const up = (e: PointerEvent) => {
      s.pointers.delete(e.pointerId);
      if (s.pointers.size < 2) s.pinch = null;
      if (!s.drag) return;
      const d = s.drag;
      s.drag = null;
      if (d.moved <= 4) s.props.onSelect(d.kind === "node" ? d.id! : null);
      else if (d.kind === "pan") kick();
      if (performance.now() - d.t > 80) s.vel = { x: 0, y: 0 };
    };
    const dbl = (e: MouseEvent) => {
      const p = local(e);
      const id = hit(p.x, p.y);
      if (id) {
        const q = s.props.pos.get(id)!;
        tweenTo({ ...q, k: Math.min(3, Math.max(1.6, s.cam.k * 1.8)) });
        s.props.onSelect(id);
      } else tweenTo(bounds());
    };
    const key = (e: KeyboardEvent) => {
      const step = 80 / s.cam.k;
      const m: Record<string, () => void> = {
        ArrowLeft: () => tweenTo({ ...s.cam, x: s.cam.x - step }, 200),
        ArrowRight: () => tweenTo({ ...s.cam, x: s.cam.x + step }, 200),
        ArrowUp: () => tweenTo({ ...s.cam, y: s.cam.y - step }, 200),
        ArrowDown: () => tweenTo({ ...s.cam, y: s.cam.y + step }, 200),
        "+": () => tweenTo({ ...s.cam, k: Math.min(6, s.cam.k * 1.3) }, 250),
        "=": () => tweenTo({ ...s.cam, k: Math.min(6, s.cam.k * 1.3) }, 250),
        "-": () => tweenTo({ ...s.cam, k: Math.max(0.06, s.cam.k / 1.3) }, 250),
        f: () => tweenTo(bounds()),
        Escape: () => s.props.onSelect(null),
      };
      if (m[e.key]) {
        e.preventDefault();
        m[e.key]();
      }
    };
    const leave = () => {
      if (s.hover) {
        s.hover = null;
        s.props.onHover?.(null);
        kick();
      }
    };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("gesturestart", gStart as EventListener);
    el.addEventListener("gesturechange", gChange as EventListener);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("dblclick", dbl);
    el.addEventListener("keydown", key);
    el.addEventListener("pointerleave", leave);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(s.raf);
      s.raf = 0;
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("gesturestart", gStart as EventListener);
      el.removeEventListener("gesturechange", gChange as EventListener);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("dblclick", dbl);
      el.removeEventListener("keydown", key);
      el.removeEventListener("pointerleave", leave);
    };
  }, []);  

  return (
    <div ref={wrap} className="brain-canvas">
      <canvas
        ref={cv}
        tabIndex={0}
        role="application"
        aria-label="Your notes as a map. Two fingers to move, pinch to zoom, double-click a point to dive in."
        style={{ display: "block", touchAction: "none", cursor: "grab", outline: "none" }}
      />
    </div>
  );
});

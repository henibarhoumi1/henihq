// The Brain's map: notes and people as points, links as lines, groups found by how notes connect, each group
// named by the words its notes share, and the patterns worth noticing. Pure functions, tested.
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum,
} from "d3-force";
import { label, type Kind, type Note } from "./model";

export interface GNode extends SimulationNodeDatum {
  id: string;
  text: string;
  kind: Kind | "person";
  deg: number;
  cluster: number;
  created: number;
  x: number;
  y: number;
}
export interface GEdge {
  s: string;
  t: string;
  kind: "link" | "person";
}
export interface Cluster {
  id: number;
  name: string;
  words: string[];
  size: number;
  x: number;
  y: number;
  r: number;
  recent: number;
}

const STOP = new Set(
  (
    "a an and are as at be but by for from has have i if in into is it its me my no not of on or our so that the their them then there these they this to too up was we were what when which who will with you your " +
    "just like get got really very more much some can could would should about after again all also am any because been before being both did do does doing down each few had he her here him his how its let made make many may might must now off once only other out over own same she still such than those through under until us want way well where while why yes yet " +
    "le la les un une des du de et en au aux ce cette ces est sont pour pas par sur dans avec que qui ne se sa son ses mes mon ma tu il elle on nous vous ils elles je j l d qu c n s plus tout tres très fait faire comme mais ou donc car si y a " +
    "w fi el ya bech ama kif ken"
  ).split(/\s+/),
);

export function words(text: string): string[] {
  return (
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .match(/[a-z][a-z0-9-]{2,}/g) ?? []
  ).filter((w) => !STOP.has(w));
}

/** Groups by label propagation: each point takes the most common group among its neighbours, until stable. */
export function communities(ids: string[], edges: GEdge[]): Map<string, number> {
  const nb = new Map<string, string[]>(ids.map((i) => [i, []]));
  for (const e of edges) {
    nb.get(e.s)?.push(e.t);
    nb.get(e.t)?.push(e.s);
  }
  const lab = new Map(ids.map((id, i) => [id, i]));
  const order = [...ids].sort();
  for (let round = 0; round < 20; round++) {
    let changed = false;
    for (const id of order) {
      const ns = nb.get(id)!;
      if (!ns.length) continue;
      const count = new Map<number, number>();
      for (const n of ns) count.set(lab.get(n)!, (count.get(lab.get(n)!) ?? 0) + 1);
      let best = lab.get(id)!,
        bc = count.get(best) ?? 0;
      for (const [l, c] of count)
        if (c > bc || (c === bc && l < best)) {
          best = l;
          bc = c;
        }
      if (best !== lab.get(id)) {
        lab.set(id, best);
        changed = true;
      }
    }
    if (!changed) break;
  }
  // Renumber biggest first; singletons share group −1.
  const sizes = new Map<number, number>();
  for (const l of lab.values()) sizes.set(l, (sizes.get(l) ?? 0) + 1);
  const ranked = [...sizes.entries()]
    .filter(([, s]) => s >= 2)
    .sort((a, b) => b[1] - a[1])
    .map(([l]) => l);
  const re = new Map(ranked.map((l, i) => [l, i]));
  return new Map([...lab.entries()].map(([id, l]) => [id, re.get(l) ?? -1]));
}

/** Words that set a group apart: frequent inside it, rare outside (tf-idf over groups). */
export function nameGroups(groups: Map<number, string[]>, docs: Map<string, string[]>): Map<number, string[]> {
  const df = new Map<string, number>();
  const tf = new Map<number, Map<string, number>>();
  for (const [g, ids] of groups) {
    const t = new Map<string, number>();
    for (const id of ids) for (const w of new Set(docs.get(id) ?? [])) t.set(w, (t.get(w) ?? 0) + 1);
    tf.set(g, t);
    for (const w of t.keys()) df.set(w, (df.get(w) ?? 0) + 1);
  }
  const G = groups.size;
  const out = new Map<number, string[]>();
  for (const [g, t] of tf) {
    const scored = [...t.entries()]
      .filter(([, c]) => c >= 2 || (groups.get(g)?.length ?? 0) <= 3)
      .map(([w, c]) => [w, c * Math.log(1 + G / (df.get(w) ?? 1))] as const);
    out.set(
      g,
      scored
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([w]) => w),
    );
  }
  return out;
}

export function build(
  notes: Note[],
  links: { a: string; b: string }[],
  people: { id: string; name: string }[],
  showPeople: boolean,
) {
  const ids = new Set(notes.map((n) => n.id));
  const edges: GEdge[] = links
    .filter((l) => ids.has(l.a) && ids.has(l.b))
    .map((l) => ({ s: l.a, t: l.b, kind: "link" }));
  const nodes: GNode[] = notes.map((n) => ({
    id: n.id,
    text: label(n),
    kind: n.kind,
    deg: 0,
    cluster: -1,
    created: Date.parse(n.created_at),
    x: 0,
    y: 0,
  }));
  if (showPeople) {
    const used = new Set(notes.flatMap((n) => n.people));
    for (const p of people)
      if (used.has(p.id))
        nodes.push({ id: "p:" + p.id, text: p.name, kind: "person", deg: 0, cluster: -1, created: 0, x: 0, y: 0 });
    const have = new Set(nodes.map((n) => n.id));
    for (const n of notes)
      for (const p of n.people) if (have.has("p:" + p)) edges.push({ s: n.id, t: "p:" + p, kind: "person" });
  }
  const deg = new Map<string, number>();
  for (const e of edges) {
    deg.set(e.s, (deg.get(e.s) ?? 0) + 1);
    deg.set(e.t, (deg.get(e.t) ?? 0) + 1);
  }
  for (const n of nodes) n.deg = deg.get(n.id) ?? 0;
  const com = communities(
    nodes.map((n) => n.id),
    edges,
  );
  for (const n of nodes) n.cluster = com.get(n.id) ?? -1;
  return { nodes, edges };
}

const seed = (id: string, salt: number) => {
  let h = salt;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (h % 10000) / 10000;
};

/** The map layout: groups pulled toward their own spot on a ring, so themes sit apart and read as islands. */
const layoutCache = new Map<string, Map<string, { x: number; y: number }>>();
export function layout(nodes: GNode[], edges: GEdge[]) {
  // Same notes and links as last visit: reuse the finished layout instead of working it out again.
  const key = nodes.map((n) => n.id + n.cluster).join(",") + "|" + edges.map((e) => e.s + e.t).join(",");
  const hit = layoutCache.get(key);
  if (hit) {
    for (const n of nodes) {
      const p = hit.get(n.id);
      if (p) {
        n.x = p.x;
        n.y = p.y;
      }
    }
    return new Map(hit);
  }
  const out = layoutFresh(nodes, edges);
  if (layoutCache.size > 6) layoutCache.clear();
  layoutCache.set(key, new Map(out));
  return out;
}

function layoutFresh(nodes: GNode[], edges: GEdge[]) {
  const groups = [...new Set(nodes.map((n) => n.cluster).filter((c) => c >= 0))];
  const R = 160 + Math.sqrt(nodes.length) * 34;
  const anchor = new Map(
    groups.map((g, i) => {
      const a = (i / Math.max(1, groups.length)) * Math.PI * 2 + 0.3;
      const r = groups.length <= 1 ? 0 : R * (0.55 + 0.45 * ((i % 3) / 2));
      return [g, { x: Math.cos(a) * r, y: Math.sin(a) * r }];
    }),
  );
  for (const n of nodes) {
    const a = anchor.get(n.cluster);
    const spread = a ? 140 : R * 1.25;
    n.x = (a?.x ?? 0) + (seed(n.id, 7) - 0.5) * spread;
    n.y = (a?.y ?? 0) + (seed(n.id, 13) - 0.5) * spread;
  }
  const sim = forceSimulation(nodes)
    .force(
      "link",
      forceLink<GNode, { source: string; target: string }>(edges.map((e) => ({ source: e.s, target: e.t })))
        .id((d) => d.id)
        .distance((l) => ((l.source as unknown as GNode).cluster === (l.target as unknown as GNode).cluster ? 46 : 120))
        .strength(0.6),
    )
    .force(
      "charge",
      forceManyBody<GNode>()
        .strength((d) => -60 - d.deg * 14)
        .distanceMax(500),
    )
    .force(
      "collide",
      forceCollide<GNode>((d) => 10 + Math.min(d.deg, 10) * 1.4),
    )
    .force(
      "x",
      forceX<GNode>((d) => anchor.get(d.cluster)?.x ?? 0).strength((d) => (d.cluster >= 0 ? 0.09 : 0.02)),
    )
    .force(
      "y",
      forceY<GNode>((d) => anchor.get(d.cluster)?.y ?? 0).strength((d) => (d.cluster >= 0 ? 0.09 : 0.02)),
    )
    .stop();
  const slow = typeof matchMedia === "function" && matchMedia("(max-width: 760px)").matches;
  const ticks = Math.round(Math.min(320, 120 + Math.round(40000 / Math.max(50, nodes.length))) * (slow ? 0.55 : 1));
  for (let i = 0; i < ticks; i++) sim.tick();
  return new Map(nodes.map((n) => [n.id, { x: n.x, y: n.y }]));
}

/** The timeline layout: left to right by when written, each group on its own lane. */
export function timeline(nodes: GNode[]) {
  const notes = nodes.filter((n) => n.kind !== "person");
  const t0 = Math.min(...notes.map((n) => n.created)),
    t1 = Math.max(...notes.map((n) => n.created));
  const lanes = [...new Set(nodes.map((n) => n.cluster))].sort((a, b) => (a < 0 ? 1 : b < 0 ? -1 : a - b));
  const W = Math.max(900, notes.length * 14),
    laneH = 70;
  const pos = new Map<string, { x: number; y: number }>();
  const used = new Map<string, number>();
  for (const n of notes) {
    const x = t1 > t0 ? ((n.created - t0) / (t1 - t0) - 0.5) * W : 0;
    const lane = lanes.indexOf(n.cluster);
    const key = `${lane}:${Math.round(x / 22)}`;
    const k = used.get(key) ?? 0;
    used.set(key, k + 1);
    pos.set(n.id, { x, y: (lane - (lanes.length - 1) / 2) * laneH + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 16 });
  }
  // People sit above the notes that mention them.
  for (const p of nodes.filter((n) => n.kind === "person")) pos.set(p.id, { x: 0, y: -(lanes.length / 2 + 1) * laneH });
  return { pos, t0, t1, W, lanes, laneH };
}

export interface Insight {
  themes: Cluster[];
  hubs: GNode[];
  bridges: GNode[];
  loose: GNode[];
  rising: { word: string; now: number; before: number }[];
  dormant: Note[];
  openDecisions: Note[];
}

export function insights(
  notes: Note[],
  nodes: GNode[],
  edges: GEdge[],
  pos: Map<string, { x: number; y: number }>,
  now = Date.now(),
): Insight {
  const docs = new Map(notes.map((n) => [n.id, words(`${n.title} ${n.sealed ? "" : n.body} ${n.tags.join(" ")}`)]));
  const groups = new Map<number, string[]>();
  for (const n of nodes) if (n.cluster >= 0) groups.set(n.cluster, [...(groups.get(n.cluster) ?? []), n.id]);
  const names = nameGroups(groups, docs);
  const month = 30 * 864e5;
  const themes: Cluster[] = [...groups.entries()]
    .map(([id, ids]) => {
      const ps = ids.map((i) => pos.get(i)!).filter(Boolean);
      const x = ps.reduce((t, p) => t + p.x, 0) / ps.length,
        y = ps.reduce((t, p) => t + p.y, 0) / ps.length;
      const r = Math.max(60, ...ps.map((p) => Math.hypot(p.x - x, p.y - y))) + 30;
      const nn = nodes.filter((n) => n.cluster === id);
      const w = names.get(id) ?? [];
      const top = nn.filter((n) => n.kind !== "person").sort((a, b) => b.deg - a.deg)[0];
      return {
        id,
        words: w,
        name: w.length ? w.slice(0, 2).join(" · ") : (top?.text.slice(0, 24) ?? "Group"),
        size: ids.length,
        x,
        y,
        r,
        recent: nn.filter((n) => n.created > now - month).length,
      };
    })
    .sort((a, b) => b.size - a.size);
  const nb = new Map<string, Set<number>>();
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const e of edges) {
    const a = byId.get(e.s),
      b = byId.get(e.t);
    if (!a || !b) continue;
    if (!nb.has(a.id)) nb.set(a.id, new Set());
    if (!nb.has(b.id)) nb.set(b.id, new Set());
    nb.get(a.id)!.add(b.cluster);
    nb.get(b.id)!.add(a.cluster);
  }
  const hubs = nodes
    .filter((n) => n.deg >= 2)
    .sort((a, b) => b.deg - a.deg)
    .slice(0, 5);
  const bridges = nodes
    .filter(
      (n) =>
        n.kind !== "person" &&
        [...(nb.get(n.id) ?? [])].filter((c) => c >= 0 && c !== n.cluster).length >= 1 &&
        (nb.get(n.id)?.size ?? 0) >= 2,
    )
    .sort((a, b) => (nb.get(b.id)?.size ?? 0) - (nb.get(a.id)?.size ?? 0))
    .slice(0, 5);
  const loose = nodes.filter((n) => n.deg === 0 && n.kind !== "person").sort((a, b) => b.created - a.created);
  const recentW = new Map<string, number>(),
    oldW = new Map<string, number>();
  let recentN = 0,
    oldN = 0;
  for (const n of notes) {
    const isNew = Date.parse(n.created_at) > now - month;
    if (isNew) recentN++;
    else oldN++;
    for (const w of new Set(docs.get(n.id)))
      (isNew ? recentW : oldW).set(w, ((isNew ? recentW : oldW).get(w) ?? 0) + 1);
  }
  const rising = [...recentW.entries()]
    .filter(([, c]) => c >= 2)
    .map(([word, c]) => ({
      word,
      now: c,
      before: oldW.get(word) ?? 0,
      score: c / Math.max(1, recentN) - (oldW.get(word) ?? 0) / Math.max(1, oldN),
    }))
    .filter((x) => x.score > 0.05)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(({ word, now: c, before }) => ({ word, now: c, before }));
  const dormant = notes
    .filter(
      (n) =>
        (n.kind === "idea" || n.kind === "goal") &&
        Date.parse(n.updated_at) < now - 3 * month &&
        (byId.get(n.id)?.deg ?? 0) >= 1,
    )
    .sort((a, b) => (byId.get(b.id)?.deg ?? 0) - (byId.get(a.id)?.deg ?? 0))
    .slice(0, 5);
  const today = new Date(now).toISOString().slice(0, 10);
  const openDecisions = notes
    .filter((n) => n.kind === "decision" && !n.outcome.trim() && (!n.review_on || n.review_on <= today))
    .slice(0, 5);
  return { themes, hubs, bridges, loose, rising, dormant, openDecisions };
}

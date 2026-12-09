import { useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Icon } from "@/components/Icon";
import { Clock } from "@/tools/Clock";

interface Item { to: string; name: string; icon: string; group?: string }
export const NAV: Item[] = [
  { to: "/", name: "Today", icon: "today" },
  { to: "/money", name: "Overview", icon: "money", group: "Money" },
  { to: "/money/plan", name: "Plan & forecast", icon: "target", group: "Money" },
  { to: "/money/stats", name: "Statistics", icon: "chart", group: "Money" },
  { to: "/money/entries", name: "Entries", icon: "list", group: "Money" },
  { to: "/money/goals", name: "Goals", icon: "star", group: "Money" },
  { to: "/invoices", name: "Invoices", icon: "invoice", group: "Money" },
  { to: "/ventures", name: "Business machine", icon: "venture", group: "Work" },
  { to: "/leads", name: "Leads", icon: "leads", group: "Work" },
  { to: "/contacts", name: "Contacts", icon: "contacts", group: "Work" },
  { to: "/productions", name: "Productions", icon: "film", group: "Work" },
  { to: "/brain", name: "Brain", icon: "brain", group: "Mind" },
  { to: "/journal", name: "Journal", icon: "journal", group: "Mind" },
  { to: "/training", name: "Training", icon: "training", group: "Body" },
  { to: "/nutrition", name: "Nutrition", icon: "food", group: "Body" },
  { to: "/nutrition/recipes", name: "Recipes", icon: "recipe", group: "Body" },
  { to: "/library", name: "Creative library", icon: "library", group: "Studio" },
  { to: "/pages", name: "Pages", icon: "pages", group: "Studio" },
  { to: "/whiteboards", name: "Whiteboards", icon: "board", group: "Studio" },
  { to: "/gallery", name: "Gallery", icon: "gallery", group: "Studio" },
  { to: "/tools", name: "Tools", icon: "tools", group: "Life" },
  { to: "/lists", name: "Films & music", icon: "media", group: "Life" },
  { to: "/wishlist", name: "Wishlist", icon: "wish", group: "Life" },
  { to: "/vault", name: "Vault", icon: "vault", group: "Life" },
  { to: "/settings", name: "Settings", icon: "settings", group: "Life" },
];

const TABS = [
  { to: "/", name: "Today", icon: "today", end: true },
  { to: "/money", name: "Money", icon: "money", end: false },
  { to: "/tools", name: "Tools", icon: "tools", end: false },
  { to: "/brain", name: "Brain", icon: "brain", end: false },
];

export function Shell() {
  const [palette, setPalette] = useState(false);
  const [more, setMore] = useState(false);
  const loc = useLocation();
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  // A new page starts at the top, and the phone menu closes.
  useEffect(() => { window.scrollTo(0, 0); setMore(false); }, [loc.pathname]);

  const groups = useMemo(() => {
    const out: (Item | { group: string; items: Item[] })[] = [];
    for (const it of NAV) {
      if (!it.group) { out.push(it); continue; }
      const last = out[out.length - 1];
      if (last && "items" in last && last.group === it.group) last.items.push(it);
      else out.push({ group: it.group, items: [it] });
    }
    return out;
  }, []);

  return (
    <div className="shell">
      <aside className="side">
        <div className="who"><span className="mark" aria-hidden="true">HB</span><div><b>Heni Barhoumi</b><Clock compact /></div></div>
        <button type="button" className="search" onClick={() => setPalette(true)}><span style={{ display: "flex", gap: 8, alignItems: "center" }}><Icon name="search" size={16} />Search or do</span><span className="label">⌘K</span></button>
        <nav aria-label="Main">
          {groups.map((g) => "items" in g ? (
            <div className="group" key={g.group}>
              <div className="label">{g.group}</div>
              {g.items.map((i) => <NavLink key={i.to} to={i.to} end className={({ isActive }) => (isActive ? "active" : "")}><Icon name={i.icon} size={17} />{i.name}</NavLink>)}
            </div>
          ) : (
            <NavLink key={g.to} to={g.to} end className={({ isActive }) => (isActive ? "active" : "")}><Icon name={g.icon} size={17} />{g.name}</NavLink>
          ))}
        </nav>
      </aside>
      <main className="main" key={loc.pathname}><Outlet /></main>
      <nav className="tabbar" aria-label="Main">
        {TABS.map((t) => <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => (isActive ? "active" : "")}><Icon name={t.icon} size={21} /><span>{t.name}</span></NavLink>)}
        <button type="button" className={more ? "active" : ""} onClick={() => setMore(!more)} aria-expanded={more}><Icon name="grid" size={21} /><span>All</span></button>
      </nav>
      {more && <MoreSheet onClose={() => setMore(false)} onSearch={() => { setMore(false); setPalette(true); }} />}
      {palette && <Palette onClose={() => setPalette(false)} />}
    </div>
  );
}

/** The phone's full menu: every section as a tile, search on top. */
function MoreSheet({ onClose, onSearch }: { onClose: () => void; onSearch: () => void }) {
  const groups = [...new Set(NAV.map((n) => n.group ?? ""))];
  return (
    <>
      <div className="veil" onClick={onClose} />
      <div className="more-sheet" role="dialog" aria-label="All sections">
        <div className="grabber" />
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <button type="button" className="search" onClick={onSearch} style={{ flex: 1 }}><span style={{ display: "flex", gap: 8, alignItems: "center" }}><Icon name="search" size={16} />Search or do</span></button>
          <Clock compact />
        </div>
        {groups.map((g) => (
          <div key={g || "top"} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {g && <div className="label">{g}</div>}
            <div className="tiles">
              {NAV.filter((n) => (n.group ?? "") === g).map((n) => (
                <NavLink key={n.to} to={n.to} end className={({ isActive }) => "tile" + (isActive ? " on" : "")}><Icon name={n.icon} size={22} /><span>{n.name}</span></NavLink>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function Palette({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const nav = useNavigate();
  const hits = useMemo(() => {
    const actions: Item[] = [
      { to: "/brain?capture=1", name: "Capture a thought", icon: "bulb" },
      { to: "/money?add=out", name: "Add an expense", icon: "arrowUp" },
      { to: "/money?add=in", name: "Add income", icon: "arrowDown" },
      { to: "/money?add=transfer", name: "Transfer between accounts", icon: "swap" },
      { to: "/money/plan#afford", name: "Can I afford it?", icon: "target" },
      { to: "/nutrition?add=1", name: "Log food", icon: "food" },
      { to: "/invoices/new", name: "New invoice", icon: "invoice" },
      { to: "/invoices/new?kind=quote", name: "New quote", icon: "invoice" },
      { to: "/ventures?new=1", name: "New business idea", icon: "venture" },
      { to: "/tools#calc", name: "Calculator", icon: "calc" },
      { to: "/tools#focus", name: "Focus timer", icon: "timer" },
      { to: "/pages", name: "New page", icon: "pages" },
    ];
    const all = [...actions, ...NAV.map((n) => ({ ...n, name: n.group ? `${n.group} · ${n.name}` : n.name }))];
    const s = q.trim().toLowerCase();
    return s ? all.filter((a) => a.name.toLowerCase().includes(s)) : all;
  }, [q]);
  const go = (to: string) => { nav(to); onClose(); };
  return (
    <>
      <div className="veil" onClick={onClose} />
      <div className="palette" role="dialog" aria-label="Search">
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 18px", borderBottom: "1px solid var(--hair)" }}>
          <Icon name="search" size={18} />
          <input autoFocus placeholder="Go to, or do…" value={q} aria-label="Search" style={{ border: 0 }}
            onChange={(e) => { setQ(e.target.value); setI(0); }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, hits.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
              if (e.key === "Enter" && hits[i]) go(hits[i].to);
            }} />
        </div>
        <div style={{ maxHeight: "min(420px, 60vh)", overflowY: "auto", padding: 6 }}>
          {hits.map((h, k) => (
            <button type="button" key={h.to + h.name} className={"item" + (k === i ? " sel" : "")} onMouseEnter={() => setI(k)} onClick={() => go(h.to)}>
              <span style={{ display: "flex", gap: 12, alignItems: "center" }}><Icon name={h.icon} size={17} />{h.name}</span>
            </button>
          ))}
          {hits.length === 0 && <p className="small" style={{ padding: "12px 14px" }}>Nothing called that.</p>}
        </div>
      </div>
    </>
  );
}

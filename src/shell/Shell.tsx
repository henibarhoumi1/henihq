import { useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { setLater } from "@/auth/AuthGate";

interface Item { to: string; name: string; group?: string }
export const NAV: Item[] = [
  { to: "/", name: "Today" },
  { to: "/money", name: "Overview", group: "Money" },
  { to: "/money/stats", name: "Statistics", group: "Money" },
  { to: "/money/entries", name: "Entries", group: "Money" },
  { to: "/money/goals", name: "Goals", group: "Money" },
  { to: "/invoices", name: "Invoices", group: "Money" },
  { to: "/leads", name: "Leads", group: "Work" },
  { to: "/contacts", name: "Contacts", group: "Work" },
  { to: "/productions", name: "Productions", group: "Work" },
  { to: "/brain", name: "Brain", group: "Mind" },
  { to: "/journal", name: "Journal", group: "Mind" },
  { to: "/training", name: "Training", group: "Body" },
  { to: "/nutrition", name: "Nutrition", group: "Body" },
  { to: "/pages", name: "Pages", group: "Studio" },
  { to: "/whiteboards", name: "Whiteboards", group: "Studio" },
  { to: "/gallery", name: "Gallery", group: "Studio" },
  { to: "/vault", name: "Vault" },
];

export function Shell() {
  const [palette, setPalette] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const groups: (Item | { group: string; items: Item[] })[] = [];
  for (const it of NAV) {
    if (!it.group) { groups.push(it); continue; }
    const last = groups[groups.length - 1];
    if (last && "items" in last && last.group === it.group) last.items.push(it);
    else groups.push({ group: it.group, items: [it] });
  }

  return (
    <div className="shell">
      <aside className="side">
        <div className="who"><span className="mark" aria-hidden="true">HB</span><div><b>Heni Barhoumi</b><span className="label">HQ</span></div></div>
        <button type="button" className="search" onClick={() => setPalette(true)}>Capture or search<span className="label">⌘K</span></button>
        <nav aria-label="Main">
          {groups.map((g) => "items" in g ? (
            <div className="group" key={g.group}>
              <div className="label">{g.group}</div>
              {g.items.map((i) => <NavLink key={i.to} to={i.to} end className={({ isActive }) => (isActive ? "active" : "")}>{i.name}</NavLink>)}
            </div>
          ) : (
            <NavLink key={g.to} to={g.to} end className={({ isActive }) => (isActive ? "active" : "")}>{g.name}</NavLink>
          ))}
        </nav>
        <div className="foot" style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-start" }}>
          <TwoStep />
          <button type="button" className="btn small" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </aside>
      <main className="main"><Outlet /></main>
      <nav className="tabbar" aria-label="Main">
        <NavLink to="/" end className={({ isActive }) => (isActive ? "active" : "")}>Today</NavLink>
        <NavLink to="/money" className={({ isActive }) => (isActive ? "active" : "")}>Money</NavLink>
        <NavLink to="/training" className={({ isActive }) => (isActive ? "active" : "")}>Training</NavLink>
        <NavLink to="/nutrition" className={({ isActive }) => (isActive ? "active" : "")}>Food</NavLink>
        <a href="#" onClick={(e) => { e.preventDefault(); setPalette(true); }}>More</a>
      </nav>
      {palette && <Palette onClose={() => setPalette(false)} />}
    </div>
  );
}

function Palette({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const nav = useNavigate();
  const hits = useMemo(() => {
    const actions: Item[] = [
      { to: "/brain?capture=1", name: "Capture a thought" },
      { to: "/money?add=out", name: "Add an expense" },
      { to: "/money?add=in", name: "Add income" },
      { to: "/money?add=transfer", name: "Transfer between accounts" },
      { to: "/invoices/new", name: "New invoice" },
      { to: "/pages", name: "New page" },
      { to: "/invoices/new?kind=quote", name: "New quote" },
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
        <input autoFocus placeholder="Go to, or do…" value={q} aria-label="Search"
          onChange={(e) => { setQ(e.target.value); setI(0); }}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, hits.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
            if (e.key === "Enter" && hits[i]) go(hits[i].to);
          }} />
        <div style={{ maxHeight: 360, overflowY: "auto" }}>
          {hits.map((h, k) => (
            <button type="button" key={h.to + h.name} className={"item" + (k === i ? " sel" : "")} onMouseEnter={() => setI(k)} onClick={() => go(h.to)}>
              {h.name}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

/** Shown while 2-step is off: one tap brings back the setup screen. */
function TwoStep() {
  const [off, setOff] = useState(false);
  useEffect(() => { supabase.auth.mfa.listFactors().then(({ data }) => setOff(!data?.totp.some((f) => f.status === "verified"))); }, []);
  if (!off) return null;
  return <button type="button" className="btn small line" onClick={() => { setLater(false); location.reload(); }}>Turn on 2-step</button>;
}

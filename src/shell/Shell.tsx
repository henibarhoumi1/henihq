import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { Icon } from "@/components/Icon";
import { Confirm } from "@/components/Sheet";
import { Clock } from "@/tools/Clock";

interface Item {
  to: string;
  name: string;
  icon: string;
  group?: string;
}
// Ordered by how often you open them: the day, money, food and training, your head, then work, the studio
// and the rest.
export const NAV: Item[] = [
  { to: "/", name: "Today", icon: "today" },
  { to: "/todo", name: "To-do", icon: "check" },
  { to: "/tools", name: "Tools", icon: "tools" },
  { to: "/money", name: "Overview", icon: "money", group: "Money" },
  { to: "/money/entries", name: "Entries", icon: "list", group: "Money" },
  { to: "/money/plan", name: "Plan & forecast", icon: "target", group: "Money" },
  { to: "/invoices", name: "Invoices", icon: "invoice", group: "Money" },
  { to: "/money/goals", name: "Goals", icon: "star", group: "Money" },
  { to: "/money/stats", name: "Statistics", icon: "chart", group: "Money" },
  { to: "/nutrition", name: "Nutrition", icon: "food", group: "Body" },
  { to: "/training", name: "Training", icon: "training", group: "Body" },
  { to: "/nutrition/recipes", name: "Recipes", icon: "recipe", group: "Body" },
  { to: "/journal", name: "Journal", icon: "journal", group: "Mind" },
  { to: "/brain", name: "Brain", icon: "brain", group: "Mind" },
  { to: "/leads", name: "Leads", icon: "leads", group: "Work" },
  { to: "/contacts", name: "Contacts", icon: "contacts", group: "Work" },
  { to: "/productions", name: "Productions", icon: "film", group: "Work" },
  { to: "/ventures", name: "Business machine", icon: "venture", group: "Work" },
  { to: "/whiteboards", name: "Whiteboards", icon: "board", group: "Studio" },
  { to: "/library", name: "Creative library", icon: "library", group: "Studio" },
  { to: "/pages", name: "Pages", icon: "pages", group: "Studio" },
  { to: "/gallery", name: "Gallery", icon: "gallery", group: "Studio" },
  { to: "/wishlist", name: "Wishlist", icon: "wish", group: "Life" },
  { to: "/lists", name: "Films & music", icon: "media", group: "Life" },
  { to: "/vault", name: "Vault", icon: "vault", group: "Life" },
  { to: "/settings", name: "Settings", icon: "settings", group: "Life" },
];

// The phone is for doing things on the move: the day, money, food, the gym, and the to-do list with tools.
const TABS = [
  { to: "/", name: "Today", icon: "today", end: true },
  { to: "/money", name: "Money", icon: "money", end: false },
  { to: "/nutrition", name: "Food", icon: "food", end: true },
  { to: "/training", name: "Gym", icon: "training", end: false },
  { to: "/tools", name: "To-do", icon: "check", end: false, also: "/todo" },
];

export function Shell() {
  const [palette, setPalette] = useState(false);
  const [more, setMore] = useState(false);
  const loc = useLocation();
  const [rail, setRail] = useState(() => {
    try {
      return localStorage.getItem("hq.rail") === "1";
    } catch {
      return false;
    }
  });
  const [closed, setClosed] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("hq.closed") ?? "[]");
    } catch {
      return [];
    }
  });
  const toggleRail = () =>
    setRail((r) => {
      try {
        localStorage.setItem("hq.rail", r ? "0" : "1");
      } catch {
        /* */
      }
      return !r;
    });
  const toggleGroup = (g: string) =>
    setClosed((c) => {
      const n = c.includes(g) ? c.filter((x) => x !== g) : [...c, g];
      try {
        localStorage.setItem("hq.closed", JSON.stringify(n));
      } catch {
        /* */
      }
      return n;
    });
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        toggleRail();
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => {
    const f = () => setMore(true);
    window.addEventListener("hq:all", f);
    return () => window.removeEventListener("hq:all", f);
  }, []);
  // A new page starts at the top, and the phone menu closes.
  useEffect(() => {
    window.scrollTo(0, 0);
    setMore(false);
  }, [loc.pathname]);

  const groups = useMemo(() => {
    const out: (Item | { group: string; items: Item[] })[] = [];
    for (const it of NAV) {
      if (!it.group) {
        out.push(it);
        continue;
      }
      const last = out[out.length - 1];
      if (last && "items" in last && last.group === it.group) last.items.push(it);
      else out.push({ group: it.group, items: [it] });
    }
    return out;
  }, []);

  return (
    <div className="shell">
      <aside className={"side" + (rail ? " rail" : "")}>
        <div className="me">
          <Link to="/settings" className="me-link" title="Heni Barhoumi · Settings">
            <img src="/me.webp" alt="" width={40} height={40} className="avatar-me" />
            {!rail && (
              <span className="me-text">
                <b>Heni Barhoumi</b>
                <Clock compact />
              </span>
            )}
          </Link>
          {!rail && (
            <button
              type="button"
              className="icon-btn sm ghost"
              onClick={toggleRail}
              aria-label="Collapse the menu (⌘\)"
              title="Collapse (⌘\)"
            >
              <Icon name="back" size={15} />
            </button>
          )}
        </div>
        <button type="button" className="search" onClick={() => setPalette(true)} title="Search or do (⌘K)">
          <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Icon name="search" size={16} />
            {!rail && "Search or do"}
          </span>
          {!rail && <span className="label">⌘K</span>}
        </button>
        <nav aria-label="Main">
          {groups.map((g) => {
            if (!("items" in g))
              return (
                <NavLink
                  key={g.to}
                  to={g.to}
                  end
                  title={rail ? g.name : undefined}
                  className={({ isActive }) => (isActive ? "active" : "")}
                >
                  <Icon name={g.icon} size={18} />
                  <span>{g.name}</span>
                </NavLink>
              );
            const here = g.items.some((i) =>
              i.to === "/" ? loc.pathname === "/" : loc.pathname === i.to || loc.pathname.startsWith(i.to + "/"),
            );
            const open = rail || here || !closed.includes(g.group);
            return (
              <div className="group" key={g.group}>
                {rail ? (
                  <div className="rail-sep" />
                ) : (
                  <button
                    type="button"
                    className="group-head"
                    onClick={() => toggleGroup(g.group)}
                    aria-expanded={open}
                  >
                    <span>{g.group}</span>
                    <Icon name="chevron" size={13} className={open ? "turn" : ""} />
                  </button>
                )}
                {open &&
                  g.items.map((i) => (
                    <NavLink
                      key={i.to}
                      to={i.to}
                      end
                      title={rail ? i.name : undefined}
                      className={({ isActive }) => (isActive ? "active" : "")}
                    >
                      <Icon name={i.icon} size={18} />
                      <span>{i.name}</span>
                    </NavLink>
                  ))}
              </div>
            );
          })}
        </nav>
        <div className="side-foot">
          {rail ? (
            <button
              type="button"
              className="icon-btn sm ghost"
              onClick={toggleRail}
              aria-label="Expand the menu (⌘\)"
              title="Expand (⌘\)"
            >
              <Icon name="chevron" size={15} />
            </button>
          ) : (
            <Confirm
              className="side-out"
              ask="Tap again to sign out"
              onConfirm={async () => {
                await supabase.auth.signOut();
              }}
            >
              <Icon name="logout" size={16} />
              Sign out
            </Confirm>
          )}
        </div>
      </aside>
      <main className="main" key={loc.pathname}>
        <Outlet />
      </main>
      <nav className="tabbar" aria-label="Main">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) =>
              isActive || ("also" in t && loc.pathname.startsWith(t.also as string)) ? "active" : ""
            }
          >
            <Icon name={t.icon} size={21} />
            <span>{t.name}</span>
          </NavLink>
        ))}
      </nav>
      {more && (
        <MoreSheet
          onClose={() => setMore(false)}
          onSearch={() => {
            setMore(false);
            setPalette(true);
          }}
        />
      )}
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
          <Link to="/settings" aria-label="Settings">
            <img src="/me.webp" alt="" width={40} height={40} className="avatar-me" />
          </Link>
          <button type="button" className="search" onClick={onSearch} style={{ flex: 1 }}>
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <Icon name="search" size={16} />
              Search or do
            </span>
          </button>
          <Clock compact />
        </div>
        {groups.map((g) => (
          <div key={g || "top"} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {g && <div className="label">{g}</div>}
            <div className="tiles">
              {NAV.filter((n) => (n.group ?? "") === g).map((n) => (
                <NavLink key={n.to} to={n.to} end className={({ isActive }) => "tile" + (isActive ? " on" : "")}>
                  <Icon name={n.icon} size={22} />
                  <span>{n.name}</span>
                </NavLink>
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
  const go = (to: string) => {
    nav(to);
    onClose();
  };
  return (
    <>
      <div className="veil" onClick={onClose} />
      <div className="palette" role="dialog" aria-label="Search">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "0 18px",
            borderBottom: "1px solid var(--hair)",
          }}
        >
          <Icon name="search" size={18} />
          <input
            autoFocus
            placeholder="Go to, or do…"
            value={q}
            aria-label="Search"
            style={{ border: 0 }}
            onChange={(e) => {
              setQ(e.target.value);
              setI(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setI((x) => Math.min(x + 1, hits.length - 1));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setI((x) => Math.max(x - 1, 0));
              }
              if (e.key === "Enter" && hits[i]) go(hits[i].to);
            }}
          />
        </div>
        <div style={{ maxHeight: "min(420px, 60vh)", overflowY: "auto", padding: 6 }}>
          {hits.map((h, k) => (
            <button
              type="button"
              key={h.to + h.name}
              className={"item" + (k === i ? " sel" : "")}
              onMouseEnter={() => setI(k)}
              onClick={() => go(h.to)}
            >
              <span style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <Icon name={h.icon} size={17} />
                {h.name}
              </span>
            </button>
          ))}
          {hits.length === 0 && (
            <p className="small" style={{ padding: "12px 14px" }}>
              Nothing called that.
            </p>
          )}
        </div>
      </div>
    </>
  );
}

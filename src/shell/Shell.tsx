import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { Icon } from "@/components/Icon";
import { Confirm } from "@/components/Sheet";
import { Clock } from "@/tools/Clock";
import { useSettings } from "@/lib/api";
import { read, store } from "@/lib/store";
import { report } from "@/lib/report";
import { SECTIONS, sectionFor, visibleSections } from "./sections";

interface Item {
  to: string;
  name: string;
  icon: string;
}

// The phone is for doing things on the move: the day, money, food, the gym and the to-do list.
const TABS = [
  { to: "/", name: "Today", icon: "today", key: "today" },
  { to: "/money", name: "Money", icon: "money", key: "money" },
  { to: "/nutrition", name: "Food", icon: "food", key: "food" },
  { to: "/training", name: "Gym", icon: "training", key: "gym" },
  { to: "/todo", name: "To-do", icon: "check", key: "todo" },
];

/** Which optional sections are switched on (Settings → Sections). */
export function useSectionPrefs() {
  const s = useSettings().data;
  return { work: !!s?.ui?.work };
}

const scrollMemory = new Map<string, number>();

export function Shell() {
  const backToTab = useRef(false);
  const [palette, setPalette] = useState(false);
  const [more, setMore] = useState(false);
  const loc = useLocation();
  const [rail, setRail] = useState(() => read("hq.rail") === "1");
  const prefs = useSectionPrefs();
  const shown = visibleSections(prefs);
  const here = sectionFor(loc.pathname);
  const toggleRail = () =>
    setRail((r) => {
      store("hq.rail", r ? "0" : "1");
      return !r;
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
  // Count each time a section is opened (Settings → What you use).
  const sectionKey = here?.section.key;
  useEffect(() => {
    if (!sectionKey || !navigator.onLine) return;
    void supabase.rpc("note_use", { p_section: sectionKey }).then(({ error }) => {
      if (error) report("Counting a section open", error.message);
    });
  }, [sectionKey]);
  // A new page starts at the top; going back, or back to a tab, returns to where you were.
  const navType = useNavigationType();
  useEffect(() => {
    const saved = navType === "POP" || backToTab.current ? scrollMemory.get(loc.pathname) : undefined;
    backToTab.current = false;
    window.scrollTo(0, saved ?? 0);
    setMore(false);
    const remember = () => scrollMemory.set(loc.pathname, window.scrollY);
    window.addEventListener("scroll", remember, { passive: true });
    return () => window.removeEventListener("scroll", remember);
  }, [loc.pathname]);
  // The keyboard is up when the visible area shrinks a lot: the tab bar steps aside.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const f = () => document.documentElement.classList.toggle("kb-open", window.innerHeight - vv.height > 150);
    vv.addEventListener("resize", f);
    return () => vv.removeEventListener("resize", f);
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
          {shown.map((sec, k) => (
            <Fragment key={sec.key}>
              {sec.group &&
                sec.group !== shown[k - 1]?.group &&
                (rail ? <div className="rail-sep" /> : <div className="group-head">{sec.group}</div>)}
              <NavLink
                to={sec.to}
                end={sec.to === "/"}
                title={rail ? sec.name : undefined}
                className={() => (here?.section.key === sec.key ? "active" : "")}
              >
                <Icon name={sec.icon} size={18} />
                <span>{sec.name}</span>
              </NavLink>
            </Fragment>
          ))}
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
        {here && here.section.tabs.length > 1 && <SectionTabs tabs={here.section.tabs} current={here.tab?.to} />}
        <Outlet />
      </main>
      <nav className="tabbar" aria-label="Main">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            className={() => (here?.section.key === t.key ? "active" : "")}
            onClick={(e) => {
              // Tapping the tab you're on goes back to its top; another tab opens where you left it.
              if (here?.section.key === t.key && loc.pathname === t.to) {
                e.preventDefault();
                window.scrollTo({ top: 0 });
              } else backToTab.current = true;
            }}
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
  const shown = visibleSections(useSectionPrefs());
  return (
    <>
      <div className="veil" onClick={onClose} />
      <div className="more-sheet" role="dialog" aria-label="All sections">
        <div className="grabber" />
        <button type="button" className="search" onClick={onSearch}>
          <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Icon name="search" size={16} />
            Search or do
          </span>
        </button>
        <div className="tiles">
          {shown.map((n) => (
            <NavLink key={n.key} to={n.to} end className={({ isActive }) => "tile" + (isActive ? " on" : "")}>
              <Icon name={n.icon} size={22} />
              <span>{n.name}</span>
            </NavLink>
          ))}
        </div>
      </div>
    </>
  );
}

/** The pages of one section, as a row of tabs at the top. */
function SectionTabs({ tabs, current }: { tabs: { to: string; name: string }[]; current?: string }) {
  return (
    <nav className="section-tabs" aria-label="In this section">
      {tabs.map((t) => (
        <Link
          key={t.to}
          to={t.to}
          className={t.to === current ? "on" : ""}
          aria-current={t.to === current ? "page" : undefined}
        >
          {t.name}
        </Link>
      ))}
    </nav>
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
    // Every page, hidden sections included: search is how you reach what isn't in the menu.
    const pages = SECTIONS.flatMap((sec) =>
      sec.tabs.length
        ? sec.tabs.map((t) => ({
            to: t.to,
            name: t.name === sec.name ? t.name : `${sec.name} · ${t.name}`,
            icon: sec.icon,
          }))
        : [{ to: sec.to, name: sec.name, icon: sec.icon }],
    );
    const all = [...actions, ...pages];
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

import { useMemo, useState } from "react";
import { useCategories, useEntries } from "@/lib/api";
import { fmt, HATS, iso, toTnd, type Entry, type Hat } from "@/lib/money";
import { EntrySheet } from "./EntrySheet";
import { EntryRow } from "./MoneyPage";

export function EntriesPage() {
  const now = new Date();
  const [month, setMonth] = useState(iso(new Date(now.getFullYear(), now.getMonth(), 1)).slice(0, 7));
  const [y, mo] = month.split("-").map(Number);
  const from = `${month}-01`,
    to = iso(new Date(y, mo, 0));
  const entries = useEntries(from, to);
  const cats = useCategories().data ?? [];
  const [hat, setHat] = useState<Hat | "all">("all");
  const [show, setShow] = useState<"all" | "in" | "out" | "planned">("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Entry | null | "new">(null);

  const list = useMemo(
    () =>
      (entries.data ?? []).filter((e) => {
        const day = e.status === "done" ? e.done_on : e.due_on;
        if (e.status === "done" && (!day || day < from || day > to)) return false;
        if (hat !== "all" && e.hat !== hat) return false;
        if (show === "planned" && e.status !== "planned") return false;
        if ((show === "in" || show === "out") && (e.kind !== show || e.status !== "done")) return false;
        if (q && !e.title.toLowerCase().includes(q.toLowerCase())) return false;
        return true;
      }),
    [entries.data, hat, show, q, from, to],
  );

  const byCat = useMemo(() => {
    const t: Record<string, number> = {};
    for (const e of list)
      if (e.kind === "out" && e.status === "done")
        t[e.category_id ?? "none"] = (t[e.category_id ?? "none"] ?? 0) + toTnd(e);
    return Object.entries(t)
      .sort((a, b) => b[1] - a[1])
      .map(([id, v]) => ({ name: cats.find((c) => c.id === id)?.name ?? "No category", v }));
  }, [list, cats]);
  const max = Math.max(1, ...byCat.map((c) => c.v));

  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Money</div>
          <h1 className="big">Entries</h1>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <input
            className="input"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            aria-label="Month"
            style={{ width: 170 }}
          />
          <button type="button" className="btn dark" onClick={() => setOpen("new")}>
            Add
          </button>
        </div>
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <div className="chips">
          {(["all", "in", "out", "planned"] as const).map((s) => (
            <button type="button" key={s} className={"chip" + (show === s ? " on" : "")} onClick={() => setShow(s)}>
              {s === "all" ? "All" : s === "in" ? "In" : s === "out" ? "Out" : "Planned"}
            </button>
          ))}
        </div>
        <div className="chips">
          {[{ id: "all", name: "Every hat" }, ...HATS].map((h) => (
            <button
              type="button"
              key={h.id}
              className={"chip" + (hat === h.id ? " on" : "")}
              onClick={() => setHat(h.id as Hat | "all")}
            >
              {h.name}
            </button>
          ))}
        </div>
        <input
          className="input"
          placeholder="Search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ maxWidth: 220, marginLeft: "auto" }}
          aria-label="Search entries"
        />
      </div>
      <div className="two">
        <section>
          <div className="sec-head">
            <h2 className="sec">
              {list.length} {list.length === 1 ? "entry" : "entries"}
            </h2>
          </div>
          {list.length === 0 && <p className="empty">Nothing matches.</p>}
          {list.map((e) => (
            <EntryRow key={e.id} e={e} onOpen={() => setOpen(e)} />
          ))}
        </section>
        <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="sec-head">
            <h2 className="sec">Where it went</h2>
          </div>
          {byCat.length === 0 && <p className="empty">No spending in this view.</p>}
          {byCat.map((c) => (
            <div
              key={c.name}
              style={{
                display: "grid",
                gridTemplateColumns: "130px minmax(0,1fr) 70px",
                gap: 12,
                alignItems: "center",
                fontSize: 14,
              }}
            >
              <span>{c.name}</span>
              <div style={{ height: 10, width: `${(c.v / max) * 100}%`, background: "var(--violet)" }} />
              <span className="num" style={{ textAlign: "right" }}>
                {fmt(c.v)}
              </span>
            </div>
          ))}
        </section>
      </div>
      {open && <EntrySheet entry={open === "new" ? null : open} onClose={() => setOpen(null)} />}
    </>
  );
}

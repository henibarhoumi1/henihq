// Settings panels: which sections show, what went wrong (Problems), and which sections you actually use.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { must, supabase } from "@/lib/supabase";
import { useSettings } from "@/lib/api";
import { toast } from "@/components/Toast";
import { clearLocalProblems, localProblems, report } from "@/lib/report";
import { discardFailed, failed, onFailed, retryFailed } from "@/lib/queue";
import { SECTIONS } from "./sections";

/** Optional sections. Hidden ones keep their data and stay reachable from search (⌘K). */
export function SectionsPanel() {
  const qc = useQueryClient();
  const s = useSettings().data;
  const work = !!s?.ui?.work;
  async function setWork(on: boolean) {
    try {
      must(
        await supabase
          .from("settings")
          .update({ ui: { ...(s?.ui ?? {}), work: on } })
          .eq("id", true),
      );
      await qc.invalidateQueries({ queryKey: ["settings"] });
      toast(on ? "Work is back in the menu" : "Work is hidden. Its data is kept.");
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }
  return (
    <section className="panel">
      <div className="pill-head">
        <h2>Sections</h2>
      </div>
      <p className="small">
        Client work lives in Gecko, so HQ's Work section (leads, productions, invoices, contacts) is hidden. Nothing is
        deleted, and search (⌘K) still opens any of it.
      </p>
      <label className="check">
        <input type="checkbox" checked={work} onChange={(e) => void setWork(e.target.checked)} /> Show Work in the menu
      </label>
    </section>
  );
}

interface Row {
  id: string;
  at: string;
  place: string;
  message: string;
  device: string;
}

/** Everything that failed lately, and changes the database refused. */
export function ProblemsPanel() {
  const qc = useQueryClient();
  const rows = useQuery({
    queryKey: ["problems"],
    queryFn: async () =>
      must(
        await supabase
          .from("problems")
          .select("id, at, place, message, device")
          .order("at", { ascending: false })
          .limit(20),
      ) as Row[],
  });
  const [local, setLocal] = useState(localProblems);
  const [stuck, setStuck] = useState(failed().length);
  useEffect(() => onFailed(setStuck), []);
  const all = [...(rows.data ?? []), ...local.map((p, i) => ({ id: "l" + i, device: "This device, not sent", ...p }))]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 20);
  async function clear() {
    try {
      must(await supabase.from("problems").delete().gte("at", "2000-01-01"));
      clearLocalProblems();
      setLocal([]);
      qc.invalidateQueries({ queryKey: ["problems"] });
    } catch (e) {
      report("Clearing problems", e);
      toast((e as Error).message, "err");
    }
  }
  return (
    <section className="panel">
      <div className="pill-head">
        <h2>Problems</h2>
        {all.length > 0 && (
          <button type="button" className="btn small" onClick={() => void clear()}>
            Clear
          </button>
        )}
      </div>
      {stuck > 0 && (
        <div className="callout">
          <b>
            {stuck} saved change{stuck > 1 ? "s" : ""} couldn't be sent
          </b>
          <p className="small">
            The database refused {stuck > 1 ? "them" : "it"} (see below why). Send again, or let{" "}
            {stuck > 1 ? "them" : "it"} go.
          </p>
          <div className="row-actions">
            <button type="button" className="btn small dark" onClick={() => void retryFailed()}>
              Send again
            </button>
            <button type="button" className="btn small" onClick={discardFailed}>
              Let go
            </button>
          </div>
        </div>
      )}
      {all.length === 0 && stuck === 0 && <p className="small">Nothing has gone wrong lately.</p>}
      {all.map((p) => (
        <div key={p.id} className="row">
          <div className="r-main">
            <div className="r-title">{p.place}</div>
            <div className="r-sub">
              {new Date(p.at).toLocaleString("en-GB", {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}{" "}
              · {p.device}
            </div>
            <div className="r-sub mono">{p.message}</div>
          </div>
        </div>
      ))}
    </section>
  );
}

/** Opens per section over the last 30 days: what you use, and what could go. */
export function UsagePanel() {
  const since = new Date(Date.now() - 30 * 86400e3).toISOString().slice(0, 10);
  const use = useQuery({
    queryKey: ["section-use", since],
    queryFn: async () =>
      must(await supabase.from("section_use").select("section, opens").gte("day", since)) as {
        section: string;
        opens: number;
      }[],
  });
  const totals = new Map<string, number>();
  for (const r of use.data ?? []) totals.set(r.section, (totals.get(r.section) ?? 0) + r.opens);
  const rows = SECTIONS.map((s) => ({ name: s.name, n: totals.get(s.key) ?? 0 })).sort((a, b) => b.n - a.n);
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <section className="panel">
      <div className="pill-head">
        <h2>What you use</h2>
        <span className="small">last 30 days</span>
      </div>
      {rows.map((r) => (
        <div key={r.name} className="use-row">
          <span>{r.name}</span>
          <i style={{ width: `${(r.n / max) * 100}%` }} />
          <b className="num">{r.n}</b>
        </div>
      ))}
      <p className="small">Sections at 0 after a month are good candidates to hide.</p>
    </section>
  );
}

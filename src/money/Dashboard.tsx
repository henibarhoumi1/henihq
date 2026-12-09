import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Confirm, Field, Seg, Sheet } from "@/components/Sheet";
import { useAccounts, useCategories, useEntries, useRecurring, useSettings, type Recurring } from "@/lib/api";
import { fmt, fmtExact, HATS, iso, lastMonths, monthlySeries, toTnd, type Entry, type Hat } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import { shortDate } from "./useMoney";
import { IconPicker } from "@/components/Thumb";

/** Twelve months of in and out, bars side by side, the net written under each month. */
export function MonthChart() {
  const months = lastMonths(12);
  const from = `${months[0]}-01`;
  const to = iso(new Date());
  const entries = useEntries(from, to).data ?? [];
  const series = monthlySeries(entries, months);
  const max = Math.max(1, ...series.flatMap((s) => [s.inn, s.out]));
  const year = series.reduce((t, s) => ({ inn: t.inn + s.inn, out: t.out + s.out }), { inn: 0, out: 0 });
  const [hover, setHover] = useState<number | null>(null);
  const h = hover != null ? series[hover] : null;
  return (
    <section>
      <div className="sec-head">
        <h2 className="sec">Twelve months</h2>
        <span className="small num">
          {h
            ? `${new Date(h.month + "-01").toLocaleDateString("en-GB", { month: "long", year: "numeric" })}: in ${fmt(h.inn)} · out ${fmt(h.out)} · net ${h.net >= 0 ? "+" : ""}${fmt(h.net)}`
            : `In ${fmt(year.inn)} · out ${fmt(year.out)} · kept ${fmt(year.inn - year.out)} TND`}
        </span>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(12, minmax(0,1fr))",
          gap: 8,
          alignItems: "end",
          height: 180,
          paddingTop: 16,
        }}
        role="img"
        aria-label="Money in and out for each of the last twelve months"
      >
        {series.map((s, i) => (
          <div
            key={s.month}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onClick={() => setHover(hover === i ? null : i)}
            style={{
              display: "flex",
              gap: 2,
              alignItems: "end",
              height: "100%",
              cursor: "pointer",
              opacity: hover == null || hover === i ? 1 : 0.4,
            }}
          >
            <div
              title={`In ${fmt(s.inn)}`}
              style={{
                flex: 1,
                height: `${(s.inn / max) * 100}%`,
                minHeight: s.inn ? 2 : 0,
                background: "var(--paper-ink)",
                borderRadius: "3px 3px 0 0",
              }}
            />
            <div
              title={`Out ${fmt(s.out)}`}
              style={{
                flex: 1,
                height: `${(s.out / max) * 100}%`,
                minHeight: s.out ? 2 : 0,
                background: "var(--lilac)",
                borderRadius: "3px 3px 0 0",
              }}
            />
          </div>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(12, minmax(0,1fr))", gap: 8, marginTop: 6 }}>
        {series.map((s) => (
          <div key={s.month} style={{ textAlign: "center" }}>
            <div className="label" style={{ fontSize: 12 }}>
              {new Date(s.month + "-01").toLocaleDateString("en-GB", { month: "short" }).toUpperCase()}
            </div>
            <div className="num" style={{ fontSize: 12, color: s.net < 0 ? "var(--danger)" : "var(--ink)" }}>
              {s.inn || s.out ? `${s.net >= 0 ? "+" : "−"}${fmt(Math.abs(s.net) / 1000)}k` : ""}
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 16, marginTop: 10 }} className="small">
        <span>
          <i
            style={{ display: "inline-block", width: 10, height: 10, background: "var(--paper-ink)", marginRight: 6 }}
          />
          In
        </span>
        <span>
          <i style={{ display: "inline-block", width: 10, height: 10, background: "var(--lilac)", marginRight: 6 }} />
          Out
        </span>
        <span style={{ color: "var(--label)" }}>Tap a month for its numbers</span>
      </div>
    </section>
  );
}

/** This month's spending per category against the budget you set (from the split, or by hand). */
export function BudgetVsActual({ list, from }: { list: Entry[]; from: string }) {
  const cats = useCategories().data ?? [];
  const qc = useQueryClient();
  const budgets =
    useQuery({
      queryKey: ["budgets", from],
      queryFn: async () =>
        (
          must(await supabase.from("budgets").select("category_id, amount").eq("month", from)) as {
            category_id: string;
            amount: number;
          }[]
        ).map((b) => ({ ...b, amount: Number(b.amount) })),
    }).data ?? [];
  const spent: Record<string, number> = {};
  for (const e of list)
    if (e.kind === "out" && e.status === "done" && e.done_on && e.done_on >= from && e.category_id)
      spent[e.category_id] = (spent[e.category_id] ?? 0) + toTnd(e);
  const rows = cats
    .filter((c) => c.kind === "out" && (budgets.some((b) => b.category_id === c.id) || spent[c.id]))
    .map((c) => ({ c, budget: budgets.find((b) => b.category_id === c.id)?.amount ?? 0, spent: spent[c.id] ?? 0 }))
    .sort((a, b) => b.spent - a.spent);
  const [edit, setEdit] = useState<string | null>(null);
  const [val, setVal] = useState("");
  async function setBudget(category_id: string, amount: number) {
    if (amount > 0) must(await supabase.from("budgets").upsert({ month: from, category_id, amount }));
    else must(await supabase.from("budgets").delete().eq("month", from).eq("category_id", category_id));
    qc.invalidateQueries({ queryKey: ["budgets"] });
    setEdit(null);
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="sec-head">
        <h2 className="sec">Budgets this month</h2>
        <span className="label">Tap a budget to change it</span>
      </div>
      {rows.length === 0 && (
        <p className="empty">
          No budgets yet. Use "Set as budgets" under the split, or spend something and set one here.
        </p>
      )}
      {rows.map(({ c, budget, spent: s }) => {
        const over = budget > 0 && s > budget;
        const pct = budget > 0 ? Math.min(100, (s / budget) * 100) : 100;
        return (
          <div key={c.id} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, gap: 10 }}>
              <b>{c.name}</b>
              {edit === c.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void setBudget(c.id, Number(val) || 0);
                  }}
                  style={{ display: "flex", gap: 6 }}
                >
                  <input
                    className="input num"
                    autoFocus
                    style={{ width: 100, minHeight: 32, padding: "4px 8px" }}
                    value={val}
                    onChange={(e) => setVal(e.target.value)}
                    aria-label={`Budget for ${c.name}`}
                  />
                  <button className="btn small">Set</button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEdit(c.id);
                    setVal(budget ? String(budget) : "");
                  }}
                  className="num"
                  style={{ border: 0, background: "none", padding: 0, color: over ? "var(--danger)" : "var(--ink)" }}
                >
                  {fmt(s)} {budget ? `/ ${fmt(budget)}` : "· no budget"}
                  {over ? ` · ${fmt(s - budget)} over` : budget ? ` · ${fmt(budget - s)} left` : ""}
                </button>
              )}
            </div>
            <div className="bar">
              <i
                style={{ width: `${pct}%`, background: over ? "var(--danger)" : budget ? undefined : "var(--lilac)" }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Bills and payments planned for the next 30 days; one tap marks one paid or received. */
export function Upcoming({ list, onOpen }: { list: Entry[]; onOpen: (e: Entry) => void }) {
  const qc = useQueryClient();
  const today = iso(new Date());
  const until = iso(new Date(Date.now() + 30 * 864e5));
  const rows = list
    .filter((e) => e.status === "planned" && (e.due_on ?? today) <= until)
    .sort((a, b) => ((a.due_on ?? "") < (b.due_on ?? "") ? -1 : 1));
  async function done(e: Entry) {
    must(await supabase.from("entries").update({ status: "done", done_on: today }).eq("id", e.id));
    qc.invalidateQueries();
  }
  return (
    <div>
      <div className="sec-head">
        <h2 className="sec">Next 30 days</h2>
        <span className="num small">
          +{fmt(rows.filter((r) => r.kind === "in").reduce((t, r) => t + toTnd(r), 0))} · −
          {fmt(rows.filter((r) => r.kind === "out").reduce((t, r) => t + toTnd(r), 0))}
        </span>
      </div>
      {rows.length === 0 && <p className="empty">Nothing planned. Add a planned entry or a recurring bill.</p>}
      {rows.map((e) => {
        const late = e.due_on && e.due_on < today;
        return (
          <div key={e.id} className="row">
            <button
              type="button"
              className="r-main"
              onClick={() => onOpen(e)}
              style={{ border: 0, background: "none", padding: 0, textAlign: "left" }}
            >
              <div className="r-title">{e.title}</div>
              <div className="r-sub" style={{ color: late ? "var(--danger)" : undefined }}>
                {late ? "Late · was due " : "Due "}
                {shortDate(e.due_on)}
                {e.recurring_id ? " · recurring" : ""}
              </div>
            </button>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <span className="num" style={{ fontWeight: 700 }}>
                {e.kind === "in" ? "+" : "−"}
                {fmtExact(e.amount, e.currency)} <span className="small">{e.currency}</span>
              </span>
              <button type="button" className="btn small" onClick={() => done(e)}>
                {e.kind === "in" ? "Received" : "Paid"}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export { useRecurringSync } from "./recurringSync";

export function RecurringList() {
  const rec = useRecurring().data ?? [];
  const [open, setOpen] = useState<Recurring | null | "new">(null);
  const monthly = rec.reduce(
    (t, r) =>
      t +
      (r.kind === "out" ? 1 : -1) * Number(r.amount) * (r.every === "week" ? 52 / 12 : r.every === "year" ? 1 / 12 : 1),
    0,
  );
  return (
    <div>
      <div className="sec-head">
        <h2 className="sec">Recurring</h2>
        <button type="button" className="btn small" onClick={() => setOpen("new")}>
          Add
        </button>
      </div>
      {rec.length === 0 && (
        <p className="empty">
          Rent, subscriptions, a monthly retainer: add them once and they show up as planned entries by themselves.
        </p>
      )}
      {rec.map((r) => (
        <button key={r.id} type="button" className="row click" onClick={() => setOpen(r)}>
          <div className="r-main">
            <div className="r-title">{r.title}</div>
            <div className="r-sub">
              Every {r.every} · next {shortDate(r.next_on)}
            </div>
          </div>
          <span className="num" style={{ fontWeight: 700 }}>
            {r.kind === "in" ? "+" : "−"}
            {fmtExact(Number(r.amount), r.currency)}
          </span>
        </button>
      ))}
      {rec.length > 0 && (
        <p className="small">
          About {fmt(Math.abs(monthly))} TND a month {monthly >= 0 ? "going out" : "coming in"} on repeat.
        </p>
      )}
      {open && <RecurringSheet r={open === "new" ? null : open} onClose={() => setOpen(null)} />}
    </div>
  );
}

export function RecurringSheet({
  r,
  sub = false,
  onClose,
}: {
  r: Recurring | null;
  sub?: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const accounts = useAccounts().data ?? [];
  const cats = useCategories().data ?? [];
  const [v, setV] = useState<Partial<Recurring>>(
    r ?? {
      title: "",
      kind: "out",
      amount: 0,
      currency: "TND",
      every: "month",
      next_on: iso(new Date()),
      hat: "personal",
      account_id: accounts[0]?.id ?? null,
      category_id: sub ? (cats.find((c) => c.name === "Software")?.id ?? null) : null,
      active: true,
      subscription: sub,
      cancel_by: null,
      note: "",
    },
  );
  const [err, setErr] = useState("");
  const set = (p: Partial<Recurring>) => setV({ ...v, ...p });
  async function save() {
    if (!v.title?.trim() || !(Number(v.amount) > 0)) return setErr("A name and an amount.");
    const row = {
      title: v.title.trim(),
      kind: v.kind,
      amount: Number(v.amount),
      currency: v.currency,
      every: v.every,
      next_on: v.next_on,
      hat: v.hat,
      account_id: v.account_id || null,
      category_id: v.category_id || null,
      active: true,
      subscription: v.kind === "out" && !!v.subscription,
      cancel_by: v.subscription ? v.cancel_by || null : null,
      note: v.note ?? "",
      icon: v.icon ?? "",
    };
    must(
      r ? await supabase.from("recurring").update(row).eq("id", r.id) : await supabase.from("recurring").insert(row),
    );
    qc.invalidateQueries();
    onClose();
  }
  async function remove(alsoPlanned: boolean) {
    if (!r) return;
    if (alsoPlanned) must(await supabase.from("entries").delete().eq("recurring_id", r.id).eq("status", "planned"));
    must(await supabase.from("recurring").delete().eq("id", r.id));
    qc.invalidateQueries();
    onClose();
  }
  return (
    <Sheet
      title={r ? r.title : sub ? "New subscription" : "Recurring"}
      onClose={onClose}
      foot={
        <>
          {r && (
            <Confirm onConfirm={() => remove(true)} ask="Tap again: stop it and remove its planned entries">
              Stop it
            </Confirm>
          )}
          <button type="button" className="btn dark" onClick={save}>
            Save
          </button>
        </>
      }
    >
      <Seg
        label="Kind"
        value={v.kind as "in" | "out"}
        onChange={(kind) => set({ kind })}
        options={[
          { id: "out", name: "Bill" },
          { id: "in", name: "Income" },
        ]}
      />
      <Field label="What">
        <input
          className="input"
          autoFocus={!r}
          value={v.title}
          onChange={(e) => set({ title: e.target.value })}
          placeholder={v.subscription ? "Spotify" : "Studio rent"}
        />
      </Field>
      {v.kind === "out" && (
        <label style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 14 }}>
          <input type="checkbox" checked={!!v.subscription} onChange={(e) => set({ subscription: e.target.checked })} />{" "}
          It's a subscription
        </label>
      )}
      <div className="grid2">
        <Field label="Amount">
          <input
            className="input num"
            inputMode="decimal"
            value={v.amount || ""}
            onChange={(e) => set({ amount: Number(e.target.value.replace(",", ".")) || 0 })}
          />
        </Field>
        <Field label="Currency">
          <Seg
            label="Currency"
            value={v.currency ?? "TND"}
            onChange={(currency) => set({ currency })}
            options={[
              { id: "TND", name: "TND" },
              { id: "EUR", name: "EUR" },
              { id: "USD", name: "USD" },
            ]}
          />
        </Field>
      </div>
      <div className="grid2">
        <Field label="Every">
          <Seg
            label="Every"
            value={v.every as "week" | "month" | "year"}
            onChange={(every) => set({ every })}
            options={[
              { id: "week", name: "Week" },
              { id: "month", name: "Month" },
              { id: "year", name: "Year" },
            ]}
          />
        </Field>
        <Field label="Next one">
          <input className="input" type="date" value={v.next_on} onChange={(e) => set({ next_on: e.target.value })} />
        </Field>
      </div>
      <div className="grid3">
        <Field label="Account">
          <select
            className="input"
            value={v.account_id ?? ""}
            onChange={(e) => set({ account_id: e.target.value || null })}
          >
            <option value="">—</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Category">
          <select
            className="input"
            value={v.category_id ?? ""}
            onChange={(e) => set({ category_id: e.target.value || null })}
          >
            <option value="">—</option>
            {cats
              .filter((c) => c.kind === v.kind)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Hat">
          <select className="input" value={v.hat} onChange={(e) => set({ hat: e.target.value as Hat })}>
            {HATS.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {v.subscription && (
        <div className="grid2">
          <Field label="Decide by (cancel or keep)">
            <input
              className="input"
              type="date"
              value={v.cancel_by ?? ""}
              onChange={(e) => set({ cancel_by: e.target.value || null })}
            />
          </Field>
          <Field label="Note">
            <input
              className="input"
              value={v.note ?? ""}
              onChange={(e) => set({ note: e.target.value })}
              placeholder="Trial ends, shared with…"
            />
          </Field>
        </div>
      )}
      <IconPicker value={v.icon ?? ""} name={v.title ?? ""} onChange={(icon) => set({ icon })} label="Logo" />
      {err && <p className="err">{err}</p>}
    </Sheet>
  );
}

/** Rates, the cushion, and your categories. */
export function MoneySettings({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const s = useSettings().data;
  const cats = useCategories().data ?? [];
  const [eur, setEur] = useState(String(s?.fx.EUR ?? 3.4));
  const [usd, setUsd] = useState(String(s?.fx.USD ?? 3.1));
  const [buffer, setBuffer] = useState(String(s?.safe_buffer ?? 300));
  const [tax, setTax] = useState(String(s?.tax_pct ?? 20));
  const [months, setMonths] = useState(String(s?.emergency_months ?? 6));
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"in" | "out">("out");
  const [msg, setMsg] = useState("");
  async function save() {
    must(
      await supabase
        .from("settings")
        .update({
          fx: {
            ...(s?.fx ?? {}),
            EUR: Number(eur.replace(",", ".")) || 3.4,
            USD: Number(usd.replace(",", ".")) || 3.1,
          },
          safe_buffer: Number(buffer) || 0,
          tax_pct: Math.min(60, Math.max(0, Number(tax.replace(",", ".")) || 0)),
          emergency_months: Math.min(24, Math.max(1, Number(months) || 6)),
        })
        .eq("id", true),
    );
    qc.invalidateQueries();
    setMsg("Saved.");
  }
  async function addCat() {
    if (!name.trim()) return;
    must(await supabase.from("categories").insert({ name: name.trim(), kind, position: 99 }));
    setName("");
    qc.invalidateQueries({ queryKey: ["categories"] });
  }
  async function renameCat(id: string, n: string) {
    if (n.trim()) {
      must(await supabase.from("categories").update({ name: n.trim() }).eq("id", id));
      qc.invalidateQueries({ queryKey: ["categories"] });
    }
  }
  async function removeCat(id: string) {
    must(await supabase.from("categories").delete().eq("id", id));
    qc.invalidateQueries();
  }
  const byKind = useMemo(
    () => ({ out: cats.filter((c) => c.kind === "out"), in: cats.filter((c) => c.kind === "in") }),
    [cats],
  );
  return (
    <Sheet
      title="Money settings"
      onClose={onClose}
      foot={
        <button type="button" className="btn dark" onClick={save}>
          Save
        </button>
      }
    >
      <div className="grid3">
        <Field label="1 EUR in TND">
          <input className="input num" inputMode="decimal" value={eur} onChange={(e) => setEur(e.target.value)} />
        </Field>
        <Field label="1 USD in TND">
          <input className="input num" inputMode="decimal" value={usd} onChange={(e) => setUsd(e.target.value)} />
        </Field>
        <Field label="Cushion (TND)">
          <input className="input num" inputMode="numeric" value={buffer} onChange={(e) => setBuffer(e.target.value)} />
        </Field>
      </div>
      <div className="grid2">
        <Field label="Put aside for taxes (% of income)">
          <input className="input num" inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} />
        </Field>
        <Field label="Emergency fund (months of spending)">
          <input className="input num" inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} />
        </Field>
      </div>
      <p className="small">
        Rates count today's value of your EUR and USD. Each entry keeps the rate of its own day. The cushion is never
        counted as safe to spend.
      </p>
      {msg && (
        <p className="small" role="status">
          {msg}
        </p>
      )}
      {(["out", "in"] as const).map((k) => (
        <div key={k}>
          <div className="sec-head">
            <h2 className="sec">{k === "out" ? "Spending categories" : "Income categories"}</h2>
          </div>
          {byKind[k].map((c) => (
            <div key={c.id} className="row" style={{ padding: "8px 0" }}>
              <input
                defaultValue={c.name}
                onBlur={(e) => e.target.value !== c.name && renameCat(c.id, e.target.value)}
                style={{ border: 0, outline: "none", fontSize: 16, flex: 1, background: "none" }}
                aria-label="Category name"
              />
              <Confirm
                className="btn small"
                ask="Delete? Entries keep, uncategorised"
                onConfirm={() => removeCat(c.id)}
              >
                ×
              </Confirm>
            </div>
          ))}
        </div>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void addCat();
        }}
        style={{ display: "flex", gap: 8 }}
      >
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New category"
          aria-label="New category"
        />
        <select
          className="input"
          style={{ width: 110 }}
          value={kind}
          onChange={(e) => setKind(e.target.value as "in" | "out")}
        >
          <option value="out">Spending</option>
          <option value="in">Income</option>
        </select>
        <button className="btn">Add</button>
      </form>
    </Sheet>
  );
}

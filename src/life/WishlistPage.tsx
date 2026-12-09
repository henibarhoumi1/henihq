import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Confirm, Field, Seg, Sheet } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { IconPicker, Thumb } from "@/components/Thumb";
import { toast } from "@/components/Toast";
import { useRemove, useRows, useSave, useSettings } from "@/lib/api";
import { fmt, iso, rateOf } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";
import { useMoney } from "@/money/useMoney";

interface Wish {
  id: string;
  title: string;
  price: number | null;
  currency: string;
  url: string;
  category: string;
  priority: number;
  status: "want" | "saving" | "bought" | "dropped";
  note: string;
  icon: string;
  goal_id: string | null;
  bought_on: string | null;
}

/** Things you want: what they cost together, which you can buy now without touching what's set aside. */
export function WishlistPage() {
  const rows = useRows<Wish>("wishes").data;
  const m = useMoney();
  const [tab, setTab] = useState<"want" | "bought">("want");
  const [edit, setEdit] = useState<Partial<Wish> | null>(null);
  const tnd = (w: Wish) => (w.price ?? 0) * rateOf(w.currency, m.fx);
  const open = (rows ?? [])
    .filter((w) => w.status === "want" || w.status === "saving")
    .sort((a, b) => a.priority - b.priority || tnd(a) - tnd(b));
  const bought = (rows ?? []).filter((w) => w.status === "bought");
  const total = open.reduce((t, w) => t + tnd(w), 0);
  const list = tab === "want" ? open : bought;
  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Money</div>
          <h1 className="big">Wishlist</h1>
        </div>
        <button
          type="button"
          className="btn dark"
          onClick={() =>
            setEdit({
              title: "",
              price: null,
              currency: "TND",
              priority: 2,
              status: "want",
              url: "",
              category: "",
              note: "",
              icon: "",
            })
          }
        >
          <Icon name="plus" size={16} />
          Add
        </button>
      </div>
      <section className="stats" style={{ ["--cols" as string]: 3 }}>
        <div>
          <span className="label">Everything on it</span>
          <span className="stat">{fmt(total)}</span>
          <span className="small">
            TND for {open.length} thing{open.length === 1 ? "" : "s"}
          </span>
        </div>
        <div>
          <span className="label">Safe to spend now</span>
          <span className="stat">{fmt(m.safe.amount)}</span>
          <span className="small">after bills, savings and your cushion</span>
        </div>
        <div>
          <span className="label">Bought</span>
          <span className="stat">{bought.length}</span>
          <span className="small">{fmt(bought.reduce((t, w) => t + tnd(w), 0))} TND</span>
        </div>
      </section>
      <Seg
        label="Show"
        value={tab}
        onChange={setTab}
        options={[
          { id: "want", name: "Want" },
          { id: "bought", name: "Bought" },
        ]}
      />
      {rows === undefined ? (
        <div className="skeleton" style={{ height: 200 }} />
      ) : (
        <div className="cardgrid">
          {list.map((w) => {
            const cost = tnd(w);
            const can = cost > 0 && cost <= m.safe.amount;
            return (
              <div key={w.id} className="libcard">
                <button type="button" className="libmain" onClick={() => setEdit(w)}>
                  <Thumb name={w.title} icon={w.icon} url={w.url} size={52} />
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: "block", fontWeight: 600 }}>{w.title}</span>
                    <span className="small">
                      {w.price != null ? `${fmt(w.price)} ${w.currency}` : "No price yet"}
                      {w.category ? ` · ${w.category}` : ""}
                    </span>
                  </span>
                </button>
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: "auto" }}>
                  <span className="tag">{["", "Must", "Want", "Someday"][w.priority]}</span>
                  {tab === "want" && cost > 0 && (
                    <span className={"tag " + (can ? "up" : "down")}>
                      {can ? "Affordable now" : `${fmt(cost - m.safe.amount)} short`}
                    </span>
                  )}
                  {w.status === "saving" && <span className="tag">Saving</span>}
                  <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                    {w.url && (
                      <a
                        className="icon-btn sm"
                        href={w.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${w.title}`}
                      >
                        <Icon name="external" size={14} />
                      </a>
                    )}
                  </span>
                </div>
              </div>
            );
          })}
          {list.length === 0 && (
            <p className="empty">
              {tab === "want"
                ? "Add what you want: a lens, a trip, a chair. HQ tells you when it fits."
                : "Nothing bought yet."}
            </p>
          )}
        </div>
      )}
      {edit && <WishSheet item={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function WishSheet({ item, onClose }: { item: Partial<Wish>; onClose: () => void }) {
  const save = useSave("wishes", ["wishes"]);
  const remove = useRemove("wishes", ["wishes"]);
  const qc = useQueryClient();
  const fx = useSettings().data?.fx ?? {};
  const [v, setV] = useState(item);
  const set = (p: Partial<Wish>) => setV({ ...v, ...p });
  const fixUrl = (u?: string) => (u?.trim() && !/^https?:/.test(u.trim()) ? "https://" + u.trim() : (u ?? ""));
  async function saveGoal() {
    if (!v.title?.trim() || !(Number(v.price) > 0)) return toast("Add a price first.", "err");
    const g = must(
      await supabase
        .from("goals")
        .insert({ title: v.title.trim(), target: Number(v.price) * rateOf(v.currency ?? "TND", fx) })
        .select("id")
        .single(),
    ) as { id: string };
    await save.mutateAsync({ ...v, url: fixUrl(v.url), status: "saving", goal_id: g.id });
    qc.invalidateQueries({ queryKey: ["goals"] });
    toast("Goal made. Add to it from Money · Goals.");
    onClose();
  }
  return (
    <Sheet
      title={v.id ? v.title || "Edit" : "New wish"}
      onClose={onClose}
      foot={
        <>
          {v.id && (
            <Confirm
              onConfirm={async () => {
                await remove.mutateAsync(v.id!);
                onClose();
              }}
            />
          )}
          {v.id && v.status !== "bought" && (
            <button
              type="button"
              className="btn"
              onClick={async () => {
                await save.mutateAsync({ ...v, url: fixUrl(v.url), status: "bought", bought_on: iso(new Date()) });
                onClose();
              }}
            >
              Bought it
            </button>
          )}
          <button
            type="button"
            className="btn dark"
            disabled={!v.title?.trim()}
            onClick={async () => {
              await save.mutateAsync({ ...v, url: fixUrl(v.url), title: v.title!.trim() });
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <Field label="What">
        <input
          className="input"
          value={v.title ?? ""}
          onChange={(e) => set({ title: e.target.value })}
          autoFocus={!v.id}
          placeholder="Sigma 35mm f/1.4"
        />
      </Field>
      <div className="grid2">
        <Field label="Price">
          <input
            className="input num"
            inputMode="decimal"
            value={v.price ?? ""}
            onChange={(e) => set({ price: e.target.value ? Number(e.target.value.replace(",", ".")) : null })}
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
      <Seg
        label="How much"
        value={String(v.priority ?? 2)}
        onChange={(p) => set({ priority: Number(p) })}
        options={[
          { id: "1", name: "Must" },
          { id: "2", name: "Want" },
          { id: "3", name: "Someday" },
        ]}
      />
      <div className="grid2">
        <Field label="Category">
          <input
            className="input"
            value={v.category ?? ""}
            onChange={(e) => set({ category: e.target.value })}
            placeholder="Gear, home, travel"
          />
        </Field>
        <Field label="Link">
          <input className="input" inputMode="url" value={v.url ?? ""} onChange={(e) => set({ url: e.target.value })} />
        </Field>
      </div>
      <Field label="Note">
        <textarea className="input" rows={2} value={v.note ?? ""} onChange={(e) => set({ note: e.target.value })} />
      </Field>
      <IconPicker value={v.icon ?? ""} name={v.title ?? ""} url={v.url} onChange={(icon) => set({ icon })} />
      {v.id && v.status === "want" && !v.goal_id && (
        <button type="button" className="btn" onClick={saveGoal}>
          <Icon name="target" size={16} />
          Save up for it (makes a goal)
        </button>
      )}
    </Sheet>
  );
}

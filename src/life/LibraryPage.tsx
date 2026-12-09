import { useMemo, useState } from "react";
import { Confirm, Field, Sheet } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { IconPicker, Thumb } from "@/components/Thumb";
import { useRemove, useRows, useSave } from "@/lib/api";

export interface LibItem {
  id: string;
  kind: Kind;
  name: string;
  url: string;
  note: string;
  tags: string[];
  price: string;
  have: boolean;
  favorite: boolean;
  icon: string;
}
type Kind = "tool" | "ai" | "plugin" | "pack" | "effect" | "source" | "font" | "sound" | "learn" | "other";
export const LIB_KINDS: { id: Kind; name: string }[] = [
  { id: "tool", name: "Software" },
  { id: "ai", name: "AI" },
  { id: "plugin", name: "Plugins" },
  { id: "pack", name: "Packs & LUTs" },
  { id: "effect", name: "Effects & presets" },
  { id: "source", name: "Sources & references" },
  { id: "font", name: "Fonts" },
  { id: "sound", name: "Sound" },
  { id: "learn", name: "Learning" },
  { id: "other", name: "Other" },
];

/** Everything you make with: software, AI sites, plugins, packs, effects, where to find music and references. */
export function LibraryPage() {
  const rows = useRows<LibItem>("library", "name", true);
  const items = rows.data ?? [];
  const save = useSave("library", ["library"]);
  const [kind, setKind] = useState<Kind | "all" | "fav" | "have">("all");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [edit, setEdit] = useState<Partial<LibItem> | null>(null);
  const tags = useMemo(() => [...new Set(items.flatMap((i) => i.tags))].sort(), [items]);
  const list = items.filter(
    (i) =>
      (kind === "all" || (kind === "fav" ? i.favorite : kind === "have" ? i.have : i.kind === kind)) &&
      (!tag || i.tags.includes(tag)) &&
      (!q || `${i.name} ${i.note} ${i.tags.join(" ")}`.toLowerCase().includes(q.toLowerCase())),
  );
  const counts = Object.fromEntries(LIB_KINDS.map((k) => [k.id, items.filter((i) => i.kind === k.id).length]));
  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Studio</div>
          <h1 className="big">Creative library</h1>
        </div>
        <button
          type="button"
          className="btn dark"
          onClick={() =>
            setEdit({
              kind: kind === "all" || kind === "fav" || kind === "have" ? "tool" : kind,
              name: "",
              url: "",
              note: "",
              tags: [],
              price: "",
              have: true,
              favorite: false,
              icon: "",
            })
          }
        >
          <Icon name="plus" size={16} />
          Add
        </button>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <div className="search-field">
          <Icon name="search" size={16} />
          <input
            placeholder={`Search ${items.length}`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search the library"
          />
        </div>
      </div>
      <div className="chips scroll-x">
        <button type="button" className={"chip" + (kind === "all" ? " on" : "")} onClick={() => setKind("all")}>
          All
        </button>
        <button type="button" className={"chip" + (kind === "fav" ? " on" : "")} onClick={() => setKind("fav")}>
          ★ Favourites
        </button>
        <button type="button" className={"chip" + (kind === "have" ? " on" : "")} onClick={() => setKind("have")}>
          I use
        </button>
        {LIB_KINDS.filter((k) => counts[k.id]).map((k) => (
          <button
            key={k.id}
            type="button"
            className={"chip" + (kind === k.id ? " on" : "")}
            onClick={() => setKind(k.id)}
          >
            {k.name} <span style={{ opacity: 0.7 }}>{counts[k.id]}</span>
          </button>
        ))}
      </div>
      {tags.length > 0 && (
        <div className="chips scroll-x">
          {tags.map((t) => (
            <button
              key={t}
              type="button"
              className={"chip small-chip" + (tag === t ? " on" : "")}
              onClick={() => setTag(tag === t ? null : t)}
            >
              #{t}
            </button>
          ))}
        </div>
      )}
      {rows.isLoading ? (
        <div className="cardgrid">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="skeleton" style={{ height: 118 }} />
          ))}
        </div>
      ) : (
        <div className="cardgrid">
          {list.map((i) => (
            <div key={i.id} className="libcard">
              <button type="button" className="libmain" onClick={() => setEdit(i)}>
                <Thumb name={i.name} icon={i.icon} url={i.url} size={44} />
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", fontWeight: 650 }}>{i.name}</span>
                  <span className="small">
                    {LIB_KINDS.find((k) => k.id === i.kind)?.name}
                    {i.price ? ` · ${i.price}` : ""}
                    {i.have ? " · I use" : ""}
                  </span>
                </span>
              </button>
              {i.note && (
                <p className="small" style={{ margin: 0 }}>
                  {i.note}
                </p>
              )}
              <div style={{ display: "flex", gap: 6, marginTop: "auto", alignItems: "center" }}>
                {i.tags.slice(0, 3).map((t) => (
                  <span key={t} className="tag">
                    #{t}
                  </span>
                ))}
                <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className={"icon-btn sm" + (i.favorite ? " on" : "")}
                    onClick={() => save.mutate({ id: i.id, favorite: !i.favorite })}
                    aria-label={i.favorite ? "Unfavourite" : "Favourite"}
                    aria-pressed={i.favorite}
                  >
                    <Icon name="star" size={14} />
                  </button>
                  {i.url && (
                    <a
                      className="icon-btn sm"
                      href={i.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${i.name}`}
                    >
                      <Icon name="external" size={14} />
                    </a>
                  )}
                </span>
              </div>
            </div>
          ))}
          {list.length === 0 && <p className="empty">Nothing here yet.</p>}
        </div>
      )}
      {edit && <LibSheet item={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function LibSheet({ item, onClose }: { item: Partial<LibItem>; onClose: () => void }) {
  const save = useSave("library", ["library"]);
  const remove = useRemove("library", ["library"]);
  const [v, setV] = useState(item);
  const [tags, setTags] = useState((item.tags ?? []).join(", "));
  const set = (p: Partial<LibItem>) => setV({ ...v, ...p });
  async function submit() {
    if (!v.name?.trim()) return;
    let url = (v.url ?? "").trim();
    if (url && !/^https?:/.test(url)) url = "https://" + url;
    await save.mutateAsync({
      ...v,
      url,
      name: v.name.trim(),
      tags: tags
        .split(/[,#]/)
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 20),
    });
    onClose();
  }
  return (
    <Sheet
      title={v.id ? v.name || "Edit" : "Add to library"}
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
          <button type="button" className="btn dark" onClick={submit} disabled={!v.name?.trim()}>
            Save
          </button>
        </>
      }
    >
      <Field label="Name">
        <input
          className="input"
          value={v.name ?? ""}
          onChange={(e) => set({ name: e.target.value })}
          autoFocus={!v.id}
        />
      </Field>
      <Field label="Kind">
        <select className="input" value={v.kind} onChange={(e) => set({ kind: e.target.value as Kind })}>
          {LIB_KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Website">
        <input
          className="input"
          inputMode="url"
          value={v.url ?? ""}
          onChange={(e) => set({ url: e.target.value })}
          placeholder="https://"
        />
      </Field>
      <div className="grid2">
        <Field label="Price">
          <input
            className="input"
            value={v.price ?? ""}
            onChange={(e) => set({ price: e.target.value })}
            placeholder="Free, 15 €/mo, owned"
          />
        </Field>
        <Field label="Tags">
          <input
            className="input"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="color, film, grain"
          />
        </Field>
      </div>
      <Field label="Note">
        <textarea
          className="input"
          rows={3}
          value={v.note ?? ""}
          onChange={(e) => set({ note: e.target.value })}
          placeholder="What it's good for, settings you like, licence key in the Vault…"
        />
      </Field>
      <label className="check">
        <input type="checkbox" checked={!!v.have} onChange={(e) => set({ have: e.target.checked })} /> I use it
      </label>
      <label className="check">
        <input type="checkbox" checked={!!v.favorite} onChange={(e) => set({ favorite: e.target.checked })} /> Favourite
      </label>
      <IconPicker
        value={v.icon ?? ""}
        name={v.name ?? ""}
        url={v.url}
        onChange={(icon) => set({ icon })}
        label="Icon"
      />
    </Sheet>
  );
}

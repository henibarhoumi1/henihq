import { useState } from "react";
import { Confirm, Field, Seg, Sheet } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { IconPicker, Thumb } from "@/components/Thumb";
import { useRemove, useRows, useSave } from "@/lib/api";
import { iso } from "@/lib/money";

type Kind = "movie" | "series" | "song" | "album" | "book";
interface Media {
  id: string;
  kind: Kind;
  title: string;
  by: string;
  year: number | null;
  status: "want" | "doing" | "done";
  rating: number | null;
  url: string;
  note: string;
  icon: string;
  done_on: string | null;
  created_at: string;
}
const KINDS: { id: Kind; name: string; by: string; want: string; done: string; doing: string }[] = [
  { id: "movie", name: "Films", by: "Director", want: "To watch", doing: "Watching", done: "Watched" },
  { id: "series", name: "Series", by: "Creator", want: "To watch", doing: "Watching", done: "Watched" },
  { id: "song", name: "Songs", by: "Artist", want: "To listen", doing: "On repeat", done: "Saved" },
  { id: "album", name: "Albums", by: "Artist", want: "To listen", doing: "Listening", done: "Heard" },
  { id: "book", name: "Books", by: "Author", want: "To read", doing: "Reading", done: "Read" },
];

/** Films, series, songs, albums and books to keep: what's next, what you loved, and why. */
export function MediaPage() {
  const rows = useRows<Media>("media").data;
  const save = useSave("media", ["media"]);
  const [kind, setKind] = useState<Kind>("movie");
  const [status, setStatus] = useState<"want" | "doing" | "done">("want");
  const [edit, setEdit] = useState<Partial<Media> | null>(null);
  const [quick, setQuick] = useState("");
  const k = KINDS.find((x) => x.id === kind)!;
  const list = (rows ?? []).filter((m) => m.kind === kind && m.status === status);
  async function add() {
    if (!quick.trim()) return;
    const [title, by] = quick.split(/\s+[-–—]\s+/);
    await save.mutateAsync({ kind, title: title.trim(), by: (by ?? "").trim(), status });
    setQuick("");
  }
  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Life</div>
          <h1 className="big">Films & music</h1>
        </div>
      </div>
      <div className="chips scroll-x">
        {KINDS.map((x) => (
          <button
            key={x.id}
            type="button"
            className={"chip" + (kind === x.id ? " on" : "")}
            onClick={() => setKind(x.id)}
          >
            {x.name} <span style={{ opacity: 0.7 }}>{(rows ?? []).filter((m) => m.kind === x.id).length}</span>
          </button>
        ))}
      </div>
      <Seg
        label="Status"
        value={status}
        onChange={setStatus}
        options={[
          { id: "want", name: k.want },
          { id: "doing", name: k.doing },
          { id: "done", name: k.done },
        ]}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
        style={{ display: "flex", gap: 8 }}
      >
        <input
          className="input"
          value={quick}
          onChange={(e) => setQuick(e.target.value)}
          placeholder={
            kind === "song" || kind === "album"
              ? "Title – Artist"
              : kind === "book"
                ? "Title – Author"
                : "Title – Director"
          }
          aria-label="Quick add"
        />
        <button className="btn dark" disabled={!quick.trim()}>
          <Icon name="plus" size={16} />
          Add
        </button>
      </form>
      {rows === undefined ? (
        <div className="skeleton" style={{ height: 200 }} />
      ) : (
        <div className="medialist">
          {list.map((m) => (
            <div key={m.id} className="mediarow">
              <button type="button" className="libmain" onClick={() => setEdit(m)}>
                <Thumb name={m.title} icon={m.icon} size={kind === "song" || kind === "album" ? 48 : 44} />
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", fontWeight: 650 }}>
                    {m.title}
                    {m.year ? <span className="small"> · {m.year}</span> : null}
                  </span>
                  <span className="small">
                    {m.by || k.by}
                    {m.rating ? ` · ${"★".repeat(m.rating)}` : ""}
                    {m.note ? ` · ${m.note.slice(0, 60)}` : ""}
                  </span>
                </span>
              </button>
              <div style={{ display: "flex", gap: 6 }}>
                {m.url && (
                  <a
                    className="icon-btn sm"
                    href={m.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${m.title}`}
                  >
                    <Icon name="external" size={14} />
                  </a>
                )}
                {status !== "done" && (
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => save.mutate({ id: m.id, status: "done", done_on: iso(new Date()) })}
                  >
                    <Icon name="check" size={14} />
                    {k.done}
                  </button>
                )}
              </div>
            </div>
          ))}
          {list.length === 0 && (
            <p className="empty">
              Nothing in "{status === "want" ? k.want : status === "doing" ? k.doing : k.done}" yet.
            </p>
          )}
        </div>
      )}
      {edit && <MediaSheet item={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function MediaSheet({ item, onClose }: { item: Partial<Media>; onClose: () => void }) {
  const save = useSave("media", ["media"]);
  const remove = useRemove("media", ["media"]);
  const [v, setV] = useState(item);
  const set = (p: Partial<Media>) => setV({ ...v, ...p });
  const k = KINDS.find((x) => x.id === v.kind)!;
  return (
    <Sheet
      title={v.title || "Edit"}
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
          <button
            type="button"
            className="btn dark"
            onClick={async () => {
              await save.mutateAsync({
                ...v,
                url: v.url?.trim() && !/^https?:/.test(v.url.trim()) ? "https://" + v.url.trim() : (v.url ?? ""),
                done_on: v.status === "done" ? (v.done_on ?? iso(new Date())) : null,
              });
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <Field label="Title">
        <input className="input" value={v.title ?? ""} onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <div className="grid2">
        <Field label={k.by}>
          <input className="input" value={v.by ?? ""} onChange={(e) => set({ by: e.target.value })} />
        </Field>
        <Field label="Year">
          <input
            className="input num"
            inputMode="numeric"
            value={v.year ?? ""}
            onChange={(e) => set({ year: Number(e.target.value) || null })}
          />
        </Field>
      </div>
      <Field label="Kind">
        <select className="input" value={v.kind} onChange={(e) => set({ kind: e.target.value as Kind })}>
          {KINDS.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </Field>
      <Seg
        label="Status"
        value={v.status ?? "want"}
        onChange={(status) => set({ status })}
        options={[
          { id: "want", name: k.want },
          { id: "doing", name: k.doing },
          { id: "done", name: k.done },
        ]}
      />
      <div className="field">
        <span>Rating</span>
        <div style={{ display: "flex", gap: 4 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              className="icon-btn"
              style={{ color: (v.rating ?? 0) >= n ? "#fff1a8" : undefined }}
              onClick={() => set({ rating: v.rating === n ? null : n })}
              aria-label={`${n} stars`}
            >
              <Icon name="star" size={16} />
            </button>
          ))}
        </div>
      </div>
      <Field label="Link (trailer, Spotify, Letterboxd…)">
        <input className="input" inputMode="url" value={v.url ?? ""} onChange={(e) => set({ url: e.target.value })} />
      </Field>
      <Field label="Why, who recommended it, the scene you loved">
        <textarea className="input" rows={3} value={v.note ?? ""} onChange={(e) => set({ note: e.target.value })} />
      </Field>
      <IconPicker
        value={v.icon ?? ""}
        name={v.title ?? ""}
        onChange={(icon) => set({ icon })}
        label="Poster or cover"
      />
    </Sheet>
  );
}

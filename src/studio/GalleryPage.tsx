import { Empty } from "@/components/Empty";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { must, supabase } from "@/lib/supabase";
import { Confirm } from "@/components/Sheet";

interface Photo {
  id: string;
  path: string;
  thumb: string;
  width: number | null;
  height: number | null;
  taken_at: string | null;
  camera: string;
  lens: string;
  settings: string;
  album: string;
  tags: string[];
  fav: boolean;
  note: string;
  created_at: string;
}

const usePhotos = () =>
  useQuery({
    queryKey: ["photos"],
    queryFn: async () =>
      must(
        await supabase
          .from("photos")
          .select("*")
          .order("taken_at", { ascending: false, nullsFirst: false })
          .order("created_at", { ascending: false })
          .limit(2000),
      ) as Photo[],
  });

/** Signed links for private files, an hour at a time, in batches. */
function useSigned(paths: string[]) {
  const key = paths.join("|");
  return useQuery({
    enabled: paths.length > 0,
    queryKey: ["signed", key],
    staleTime: 50 * 60e3,
    queryFn: async () => {
      const out: Record<string, string> = {};
      for (let i = 0; i < paths.length; i += 100) {
        const { data } = await supabase.storage.from("gallery").createSignedUrls(paths.slice(i, i + 100), 3600);
        for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
      }
      return out;
    },
  });
}

/** A small copy for the grid, made on the device before upload. */
async function thumbnail(file: File, max = 900): Promise<{ blob: Blob; w: number; h: number }> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), "image/webp", 0.82));
  return { blob, w: bmp.width, h: bmp.height };
}

export function GalleryPage() {
  const qc = useQueryClient();
  const photos = usePhotos().data ?? [];
  const [album, setAlbum] = useState("");
  const [favs, setFavs] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState("");
  const albums = useMemo(() => [...new Set(photos.map((p) => p.album).filter(Boolean))].sort(), [photos]);
  const list = photos.filter((p) => (!album || p.album === album) && (!favs || p.fav));
  const thumbs = useSigned(list.map((p) => p.thumb || p.path)).data ?? {};

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const { default: exifr } = await import("exifr");
    let n = 0;
    for (const f of Array.from(files)) {
      n++;
      setBusy(`Uploading ${n} of ${files.length}…`);
      try {
        const id = crypto.randomUUID();
        const ext = (f.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
        const path = `${new Date().getFullYear()}/${id}.${ext}`;
        const thumbPath = `thumbs/${id}.webp`;
        const [meta, t] = await Promise.all([
          exifr
            .parse(f, [
              "Make",
              "Model",
              "LensModel",
              "FNumber",
              "ExposureTime",
              "ISO",
              "FocalLength",
              "DateTimeOriginal",
            ])
            .catch(() => null),
          thumbnail(f),
        ]);
        must(await supabase.storage.from("gallery").upload(path, f, { contentType: f.type || "image/jpeg" }));
        must(await supabase.storage.from("gallery").upload(thumbPath, t.blob, { contentType: "image/webp" }));
        const exp = meta?.ExposureTime
          ? meta.ExposureTime < 1
            ? `1/${Math.round(1 / meta.ExposureTime)}`
            : `${meta.ExposureTime}s`
          : "";
        must(
          await supabase.from("photos").insert({
            path,
            thumb: thumbPath,
            width: t.w,
            height: t.h,
            album,
            taken_at: meta?.DateTimeOriginal ? new Date(meta.DateTimeOriginal).toISOString() : null,
            camera: [meta?.Make, meta?.Model].filter(Boolean).join(" ").slice(0, 120),
            lens: String(meta?.LensModel ?? "").slice(0, 120),
            settings: [
              meta?.FocalLength ? `${Math.round(meta.FocalLength)}mm` : "",
              meta?.FNumber ? `f/${meta.FNumber}` : "",
              exp,
              meta?.ISO ? `ISO ${meta.ISO}` : "",
            ]
              .filter(Boolean)
              .join(" · "),
          }),
        );
      } catch (e) {
        setBusy(`${f.name}: ${(e as Error).message}`);
      }
    }
    setBusy("");
    qc.invalidateQueries({ queryKey: ["photos"] });
  }

  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Studio</div>
          <h1 className="big">Gallery</h1>
          <p className="lede">The photographs you love. Private, full quality.</p>
        </div>
        <label className="btn dark" style={{ cursor: "pointer" }}>
          Add photos
          <input type="file" accept="image/*" multiple hidden onChange={(e) => upload(e.target.files)} />
        </label>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <div className="chips">
          <button
            type="button"
            className={"chip" + (!album && !favs ? " on" : "")}
            onClick={() => {
              setAlbum("");
              setFavs(false);
            }}
          >
            All · {photos.length}
          </button>
          <button type="button" className={"chip" + (favs ? " on" : "")} onClick={() => setFavs(!favs)}>
            Favourites
          </button>
          {albums.map((a) => (
            <button
              type="button"
              key={a}
              className={"chip" + (album === a ? " on" : "")}
              onClick={() => setAlbum(album === a ? "" : a)}
            >
              {a}
            </button>
          ))}
        </div>
        <input
          className="input"
          style={{ maxWidth: 220, marginLeft: "auto", minHeight: 36 }}
          placeholder="New uploads go to album…"
          value={album}
          onChange={(e) => setAlbum(e.target.value)}
          aria-label="Album for new uploads"
        />
      </div>
      {busy && (
        <p className="small" role="status">
          {busy}
        </p>
      )}
      {list.length === 0 ? (
        <Empty icon="gallery" title="No photographs yet">
          The pictures you love, full quality and private. Add some from your phone or computer; camera, lens and
          settings are read from each one.
        </Empty>
      ) : (
        <div style={{ columnWidth: 260, columnGap: 10 }}>
          {list.map((p, i) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setOpen(i)}
              style={{
                display: "block",
                width: "100%",
                border: 0,
                padding: 0,
                margin: "0 0 10px",
                background: "var(--lilac-soft)",
                breakInside: "avoid",
                cursor: "zoom-in",
                position: "relative",
                aspectRatio: p.width && p.height ? `${p.width} / ${p.height}` : "4 / 3",
              }}
              aria-label={`Open photo ${i + 1}`}
            >
              {thumbs[p.thumb || p.path] && (
                <img
                  src={thumbs[p.thumb || p.path]}
                  alt={p.note || ""}
                  loading="lazy"
                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                />
              )}
              {p.fav && (
                <span className="tag" style={{ position: "absolute", top: 8, left: 8 }}>
                  FAV
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {open != null && list[open] && <Viewer list={list} at={open} onAt={setOpen} onClose={() => setOpen(null)} />}
    </>
  );
}

function Viewer({
  list,
  at,
  onAt,
  onClose,
}: {
  list: Photo[];
  at: number;
  onAt: (i: number) => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const p = list[at];
  const full = useSigned([p.path]).data?.[p.path];
  const [note, setNote] = useState(p.note);
  useEffect(() => setNote(p.note), [p.id, p.note]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && at < list.length - 1) onAt(at + 1);
      if (e.key === "ArrowLeft" && at > 0) onAt(at - 1);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [at, list.length, onAt, onClose]);
  const update = async (patch: Partial<Photo>) => {
    must(await supabase.from("photos").update(patch).eq("id", p.id));
    qc.invalidateQueries({ queryKey: ["photos"] });
  };
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Photo"
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--bg)",
        zIndex: 60,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "12px 18px",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <span className="label">
          {at + 1} / {list.length}
          {p.taken_at
            ? ` · ${new Date(p.taken_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`
            : ""}
        </span>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className={"btn small" + (p.fav ? " dark" : "")}
            onClick={() => update({ fav: !p.fav })}
            aria-pressed={p.fav}
          >
            {p.fav ? "Favourite" : "Mark favourite"}
          </button>
          {full && (
            <a className="btn small" href={full} download>
              Download
            </a>
          )}
          <Confirm
            className="btn small"
            onConfirm={async () => {
              await supabase.storage.from("gallery").remove([p.path, p.thumb].filter(Boolean));
              must(await supabase.from("photos").delete().eq("id", p.id));
              qc.invalidateQueries({ queryKey: ["photos"] });
              onClose();
            }}
          />
          <button type="button" className="btn small dark" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
          padding: "0 56px",
        }}
      >
        {at > 0 && (
          <button
            type="button"
            className="btn small"
            style={{ position: "absolute", left: 10 }}
            onClick={() => onAt(at - 1)}
            aria-label="Previous"
          >
            ←
          </button>
        )}
        {full ? (
          <img src={full} alt={p.note || ""} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
        ) : (
          <p className="label">Loading…</p>
        )}
        {at < list.length - 1 && (
          <button
            type="button"
            className="btn small"
            style={{ position: "absolute", right: 10 }}
            onClick={() => onAt(at + 1)}
            aria-label="Next"
          >
            →
          </button>
        )}
      </div>
      <div style={{ display: "flex", gap: 16, padding: "12px 18px 18px", flexWrap: "wrap", alignItems: "center" }}>
        <span className="label">
          {[p.camera, p.lens, p.settings].filter(Boolean).join(" · ") || "No camera details"}
        </span>
        <input
          className="input"
          style={{ maxWidth: 160, minHeight: 36 }}
          placeholder="Album"
          defaultValue={p.album}
          key={p.id + "a"}
          onBlur={(e) => e.target.value !== p.album && update({ album: e.target.value })}
          aria-label="Album"
        />
        <input
          className="input"
          style={{ flex: 1, minWidth: 200, minHeight: 36 }}
          placeholder="A note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note !== p.note && update({ note })}
          aria-label="Note"
        />
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { pastelFor } from "@/lib/palette";

export const pastel = pastelFor;
export const initials = (s: string) =>
  s
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "·";

type Brand = { t: string; h: string; p: string };
// Brand icons load once, after the first screen (they're ~15 KB and not needed to start).
let brands: Promise<typeof import("./brands")> | null = null;
function brandFor(url: string | undefined): Promise<Brand | null> {
  if (!url) return Promise.resolve(null);
  let host = "";
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return Promise.resolve(null); // not a web address: no brand
  }
  brands ??= import("./brands");
  return brands.then(({ BRANDS, BRAND_DOMAINS }) => {
    // The most specific match wins: mail.google.com before google.com.
    const parts = host.split(".");
    for (let i = 0; i < parts.length - 1; i++) {
      const key = BRAND_DOMAINS[parts.slice(i).join(".")];
      if (key) return BRANDS[key];
    }
    return null;
  });
}
function useBrand(url: string | undefined, skip: boolean) {
  const [b, setB] = useState<Brand | null | undefined>(skip || !url ? null : undefined);
  useEffect(() => {
    if (skip || !url) return;
    let live = true;
    void brandFor(url).then((x) => live && setB(x));
    return () => {
      live = false;
    };
  }, [url, skip]);
  return b;
}

/** The site's own small icon, for links HQ has no brand icon for. */
export function favicon(url: string, alt = false): string {
  try {
    const h = new URL(url).hostname;
    if (!h) return "";
    return alt ? `https://icons.duckduckgo.com/ip3/${h}.ico` : `https://www.google.com/s2/favicons?domain=${h}&sz=256`;
  } catch {
    return "";
  }
}

/** A picture for a thing: its own image, else its website's icon, else its initials on a pastel. */
export function Thumb({
  name,
  icon,
  url,
  size = 40,
  round = false,
}: {
  name: string;
  icon?: string;
  url?: string;
  size?: number;
  round?: boolean;
}) {
  // Own picture first; then a brand icon stored in HQ; then the site's icon (two sources); then initials.
  const [tries, setTries] = useState(0);
  const brand = useBrand(url, !!icon);
  const src = icon
    ? tries === 0
      ? icon
      : ""
    : url
      ? tries === 0
        ? favicon(url)
        : tries === 1
          ? favicon(url, true)
          : ""
      : "";
  const r = round ? "50%" : Math.round(size * 0.26);
  if (!icon && url && brand === undefined)
    return <span className="thumb site" style={{ width: size, height: size, borderRadius: r }} />;
  if (brand)
    return (
      <span className="thumb site" style={{ width: size, height: size, borderRadius: r }} title={brand.t}>
        <svg viewBox="0 0 24 24" width={size * 0.56} height={size * 0.56} aria-hidden="true">
          <path d={brand.p} fill={"#" + brand.h} />
        </svg>
      </span>
    );
  if (src)
    return (
      <span className={icon ? "thumb own" : "thumb site"} style={{ width: size, height: size, borderRadius: r }}>
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            const im = e.currentTarget;
            if (!icon && im.naturalWidth > 0 && im.naturalWidth <= 16) setTries((t) => t + 1);
          }}
          onError={() => setTries((t) => t + 1)}
        />
      </span>
    );
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: r,
        background: pastel(name),
        color: "var(--on-light)",
        display: "grid",
        placeItems: "center",
        fontWeight: 700,
        fontSize: size * 0.36,
        flexShrink: 0,
      }}
    >
      {initials(name)}
    </span>
  );
}

/** Shrinks a photo on the device to a small square (or a wider photo) so it can live in the row itself. */
export async function shrink(file: File, max = 160, square = true, quality = 0.82): Promise<string> {
  const bmp = await createImageBitmap(file);
  const s = square ? Math.min(bmp.width, bmp.height) : 0;
  const w = square ? max : Math.min(max, bmp.width),
    h = square ? max : Math.round((w / bmp.width) * bmp.height);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  if (square) g.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, w, h);
  else g.drawImage(bmp, 0, 0, w, h);
  const webp = c.toDataURL("image/webp", quality);
  return webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/jpeg", quality);
}

/** Pick, change or remove a picture. */
export function IconPicker({
  value,
  name,
  url,
  onChange,
  label = "Picture",
  photo = false,
}: {
  value: string;
  name: string;
  url?: string;
  onChange: (v: string) => void;
  label?: string;
  photo?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function pick(f?: File) {
    if (!f) return;
    setBusy(true);
    try {
      onChange(await shrink(f, photo ? 900 : 160, !photo, photo ? 0.78 : 0.85));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="field">
      <span>{label}</span>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        {photo && value ? (
          <img src={value} alt="" style={{ width: 96, height: 72, objectFit: "cover", borderRadius: 12 }} />
        ) : (
          <Thumb name={name || "?"} icon={value} url={url} size={52} />
        )}
        <button type="button" className="btn small" onClick={() => input.current?.click()} disabled={busy}>
          <Icon name="camera" size={16} />
          {busy ? "…" : value ? "Change" : "Add a picture"}
        </button>
        {value && (
          <button type="button" className="btn small" onClick={() => onChange("")}>
            Remove
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}

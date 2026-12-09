// HQ's visual rules, checked on every build: sizes from the type scale, three weights, colours only from
// the tokens in :root, and no grey or faded text. A broken rule fails the build with the line to fix.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const problems = [];
const bad = (file, line, msg) => problems.push(`${file}:${line}  ${msg}`);
const OK_COLOR = /^(var\(--[a-z0-9-]+\)|#fff|#ffffff|#000|#000000|inherit|currentColor|transparent|none)$/i;
const isGreyHex = (h) => {
  const x = h.length === 4 ? h.slice(1).split("").map((c) => parseInt(c + c, 16)) : [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const spread = Math.max(...x) - Math.min(...x);
  const mid = (x[0] + x[1] + x[2]) / 3;
  return spread < 18 && mid > 40 && mid < 225;
};

// ── The stylesheet ──────────────────────────────────────────────────────────────────────────────────
const cssFile = "src/styles/office.css";
const css = readFileSync(cssFile, "utf8").split("\n");
let inRoot = false, inKeyframes = 0, depth = 0, inPrint = false;
css.forEach((raw, i) => {
  const n = i + 1;
  const line = raw.replace(/\/\*.*?\*\//g, (c) => (c.includes("not text") ? " NOTTEXT " : ""));
  if (/^:root\s*\{/.test(line)) inRoot = true;
  if (/@keyframes/.test(line)) inKeyframes = depth + 1;
  if (/@media print/.test(line)) inPrint = true;
  depth += (line.match(/\{/g) || []).length - (line.match(/\}/g) || []).length;
  if (inRoot) { if (depth === 0) inRoot = false; return; }
  if (inKeyframes && depth < inKeyframes) inKeyframes = 0;
  if (inPrint && depth === 0) inPrint = false;
  if (/\bgr[ae]y\b/i.test(line) && !/grey|gray/.test(raw.match(/\/\*.*\*\//)?.[0] ?? "")) bad(cssFile, n, "grey is not part of HQ");
  const fs = line.match(/font-size:\s*([^;!]+)/);
  if (fs && !/^var\(--t-[1-6]\)$|^var\(--t-title\)$|em$|pt$|^inherit$/.test(fs[1].trim()) && !inPrint) bad(cssFile, n, `font-size ${fs[1].trim()} is not on the scale (use var(--t-1…6) or var(--t-title))`);
  const fw = line.match(/font-weight:\s*([^;!]+)/);
  if (fw && !/^(400|600|700|inherit)$/.test(fw[1].trim())) bad(cssFile, n, `font-weight ${fw[1].trim()} (use 400, 600 or 700)`);
  const col = line.match(/(?:^|[\s;{])color:\s*([^;!]+)/);
  if (col && !OK_COLOR.test(col[1].trim())) bad(cssFile, n, `text colour ${col[1].trim()} (use a token: var(--ink), var(--label)…)`);
  for (const h of line.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []) {
    if (/^#(fff|ffffff|000|000000)$/i.test(h)) continue;
    bad(cssFile, n, isGreyHex(h) ? `${h} is grey` : `raw colour ${h} (add it to :root as a token)`);
  }
  for (const r of line.match(/rgba?\([^)]*\)/g) ?? []) {
    const [a, b, c] = r.match(/[\d.]+/g).map(Number);
    const neutral = (a === 0 && b === 0 && c === 0) || (a === 255 && b === 255 && c === 255);
    if (!neutral) bad(cssFile, n, `raw colour ${r} (add it to :root as a token)`);
    else if (col && a === 255) bad(cssFile, n, "faded white text reads as grey (use var(--label))");
  }
  const op = line.match(/(?:^|[\s;{])opacity:\s*([\d.]+)/);
  if (op && Number(op[1]) > 0 && Number(op[1]) < 1 && !inKeyframes && !line.includes("NOTTEXT"))
    bad(cssFile, n, `opacity ${op[1]}: faded text reads as grey. Mark icons/images with /* not text */`);
});

// ── Inline styles in the screens ────────────────────────────────────────────────────────────────────
const SIZES = new Set(["12", "14", "16", "20", "28", "44", '"var(--t-title)"']);
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : f.endsWith(".tsx") ? [join(d, f)] : []));
for (const file of walk("src")) {
  readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    const n = i + 1;
    for (const m of line.matchAll(/fontSize:\s*([0-9.]+|"[^"]*")/g)) if (!SIZES.has(m[1]) && !/^"?var\(--t-/.test(m[1])) bad(file, n, `fontSize ${m[1]} is not on the scale (12 14 16 20 28 44)`);
    for (const m of line.matchAll(/fontWeight:\s*([0-9]+)\b/g)) if (!/^(400|600|700)$/.test(m[1])) bad(file, n, `fontWeight ${m[1]} (use 400, 600 or 700)`);
    for (const m of line.matchAll(/\b(color|background|borderColor):\s*"([^"]+)"/g)) {
      const v = m[2].trim();
      if (OK_COLOR.test(v) || /^(linear|radial)-gradient\(.*var\(--/.test(v) || /^var\(--[a-z0-9-]+\)$/.test(v)) continue;
      if (/^#|^rgb/.test(v)) bad(file, n, `${m[1]} ${v}: use a token`);
    }
    for (const m of line.matchAll(/\bopacity:\s*(0?\.\d+)/g)) if (!line.includes("not text")) bad(file, n, `opacity ${m[1]}: faded text reads as grey`);
  });
}

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\n✗ ${problems.length} style rule${problems.length > 1 ? "s" : ""} broken`);
  process.exit(1);
}
console.log("✓ style rules hold");

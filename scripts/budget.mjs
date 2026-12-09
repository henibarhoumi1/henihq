// Size limits, checked after every build. The phone downloads only what index.html points at to start;
// everything else loads when a section opens.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

// React + router (~80 KB) and the database client (~45 KB) are the floor; the rest is HQ's own start code.
const LIMITS = { startKB: 170, cssKB: 22, pageKB: 40 };
const dir = process.argv[2] ?? "dist";
const html = readFileSync(`${dir}/index.html`, "utf8");
const gz = (f) => gzipSync(readFileSync(`${dir}${f}`)).length / 1024;
const start = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1]);
const css = [...html.matchAll(/href="(\/assets\/[^"]+\.css)"/g)].map((m) => m[1]);
const startKB = start.reduce((s, f) => s + gz(f), 0);
const cssKB = css.reduce((s, f) => s + gz(f), 0);
// Section files: chunks built from HQ's own code (src/), not the big libraries some sections load.
const manifest = JSON.parse(readFileSync(`${dir}/.vite/manifest.json`, "utf8"));
const pages = Object.entries(manifest)
  .filter(([src, c]) => src.startsWith("src/") && c.file.endsWith(".js") && !start.includes(`/${c.file}`))
  .map(([, c]) => c.file.replace("assets/", ""));
const heavy = pages.map((f) => [f, gz(`/assets/${f}`)]).filter(([, k]) => k > LIMITS.pageKB);
console.log(`start ${startKB.toFixed(1)} KB (limit ${LIMITS.startKB}) · css ${cssKB.toFixed(1)} KB (limit ${LIMITS.cssKB}) · ${pages.length} section files`);
let bad = false;
if (startKB > LIMITS.startKB) { console.error(`✗ start is over the limit`); bad = true; }
if (cssKB > LIMITS.cssKB) { console.error(`✗ styles are over the limit`); bad = true; }
for (const [f, k] of heavy) { console.error(`✗ ${f} is ${k.toFixed(1)} KB (limit ${LIMITS.pageKB})`); bad = true; }
process.exit(bad ? 1 : 0);

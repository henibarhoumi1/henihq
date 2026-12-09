// Copies the label reader (Tesseract) and its French and English data into public/ocr, so it loads from
// HQ itself, not a third-party CDN. Runs before dev and build.
import { cpSync, existsSync, mkdirSync } from "node:fs";
const out = "public/ocr";
mkdirSync(out + "/lang", { recursive: true });
const core = "node_modules/tesseract.js-core/";
for (const f of ["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js", "tesseract-core-lstm.js", "tesseract-core-simd-lstm.js", "tesseract-core-relaxedsimd-lstm.js"])
  if (existsSync(core + f)) cpSync(core + f, `${out}/${f}`);
cpSync("node_modules/tesseract.js/dist/worker.min.js", `${out}/worker.min.js`);
for (const l of ["eng", "fra"]) cpSync(`node_modules/@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`, `${out}/lang/${l}.traineddata.gz`);
console.log("ocr assets ready");

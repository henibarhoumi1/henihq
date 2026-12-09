// Photo → text, on the device. The image is cleaned first (larger, grey, high contrast), which roughly halves
// the reading mistakes on shiny packaging. Tesseract and its French + English data load from HQ itself, the
// first time only (about 4 MB), then the browser keeps them.
import type { Worker } from "tesseract.js";

let worker: Promise<Worker> | null = null;

function getWorker(onProgress?: (p: number, what: string) => void) {
  if (!worker)
    worker = import("tesseract.js").then(({ createWorker }) =>
      createWorker(["fra", "eng"], 1, {
        workerPath: "/ocr/worker.min.js",
        corePath: "/ocr/",
        langPath: "/ocr/lang",
        gzip: true,
        logger: (m: { status: string; progress: number }) => onProgress?.(m.progress, m.status),
      }),
    );
  return worker;
}

/** Bigger, grey, contrast stretched, then black and white at the best cut (Otsu). */
export async function prepare(file: Blob): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  const long = Math.max(bmp.width, bmp.height);
  const k = Math.min(3, Math.max(1, 2200 / long));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  g.drawImage(bmp, 0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const hist = new Array(256).fill(0);
  let lo = 255,
    hi = 0;
  for (let i = 0; i < d.length; i += 4) {
    const y = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    d[i] = y;
    lo = Math.min(lo, y);
    hi = Math.max(hi, y);
  }
  const span = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const y = Math.round(((d[i] - lo) / span) * 255);
    d[i] = y;
    hist[y]++;
  }
  const total = d.length / 4;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0,
    wB = 0,
    best = 0,
    cut = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB,
      mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) ** 2;
    if (v > best) {
      best = v;
      cut = t;
    }
  }
  // Light text on a dark label: flip so the text is dark.
  let dark = 0;
  for (let t = 0; t < cut; t++) dark += hist[t];
  const flip = dark > total * 0.6;
  for (let i = 0; i < d.length; i += 4) {
    const on = d[i] > cut;
    const v = (flip ? !on : on) ? 255 : 0;
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

export async function readText(file: Blob, onProgress?: (p: number, what: string) => void): Promise<string> {
  const w = await getWorker(onProgress);
  const canvas = await prepare(file);
  const { data } = await w.recognize(canvas);
  // If the cleaned version reads badly (very little text), try the photo as it is.
  if ((data.text.match(/\d/g) ?? []).length < 6) {
    const raw = await w.recognize(file as File);
    return raw.data.text.length > data.text.length ? raw.data.text : data.text;
  }
  return data.text;
}

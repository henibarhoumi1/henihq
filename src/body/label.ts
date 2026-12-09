// Reading a nutrition label from the text a photo gives back. French, English (and the numbers on Arabic
// labels, which are written the same way). Pure and tested; the photo-to-text part lives in ocr.ts.

export interface LabelValues {
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  sugar: number | null;
  salt: number | null;
  per: "g" | "ml";
  serving: number | null;
  name: string;
  check: "ok" | "off" | "partial";
}

const clean = (t: string) =>
  t
    .replace(/\r/g, "")
    .replace(/(\d)[oO](?=[\d.,]|\s*(g|kcal|kj)\b)/gi, "$10") // 1O g → 10 g, 5O,2 → 50,2
    .replace(/(\d)\s*[,·]\s*(\d)/g, "$1.$2") // 12,5 → 12.5
    .replace(/\b[oO](?=[.,]\d)/g, "0"); // O.5 → 0.5

/** The first amount on a line after its keyword, as OCR wrote it: "12.5 g", "12.5g", "<0.5", "1259" (12,5 g). */
function token(line: string, after: number): string | null {
  const m = line
    .slice(after)
    .replace(/</g, "")
    .match(/(\d+(?:\.\d+)?)\s?(g|gr|9)?\b/i);
  return m ? m[1] + (m[2] ? (m[2].toLowerCase() === "9" ? "9" : "g") : "") : null;
}

interface Cand {
  v: number;
  pen: number;
}
/** Every way OCR's token could be read: commas it dropped, a "g" it read as "9". Penalty = how much we guessed. */
export function readings(raw: string, max = 100): Cand[] {
  const out: Cand[] = [];
  const unit = /g$/.test(raw);
  // eslint-disable-next-line no-control-regex -- a placeholder character marks a dropped "g"
  const body = raw.replace(/[g9]$/, (x) => (x === "9" && raw.length > 1 ? "\u0000" : "")).replace(/\u0000$/, "");
  const bases: { s: string; pen: number }[] = [];
  if (/9$/.test(raw) && raw.length > 1) {
    bases.push({ s: raw, pen: 0.4 });
    bases.push({ s: raw.slice(0, -1), pen: 0.1 });
  } else bases.push({ s: unit ? raw.slice(0, -1) : body, pen: 0 });
  for (const b of bases) {
    if (!b.s || !/\d/.test(b.s)) continue;
    const dec = (b.s.split(".")[1] ?? "").length;
    if (b.s.includes(".")) out.push({ v: Number(b.s), pen: b.pen + (dec >= 2 ? 0.3 * (dec - 1) : 0) });
    else {
      if (/^0\d/.test(b.s)) {
        out.push({ v: Number("0." + b.s.slice(1)), pen: b.pen + 0.2 });
        continue;
      } // "045" is 0,45
      out.push({ v: Number(b.s), pen: b.pen });
      if (b.s.length >= 2) out.push({ v: Number(b.s) / 10, pen: b.pen + 1 });
      if (b.s.length >= 3) out.push({ v: Number(b.s) / 100, pen: b.pen + 1.6 });
    }
  }
  return out.filter((c) => Number.isFinite(c.v) && c.v <= max);
}

const KEYS = {
  energy: /(e|é)nergie|energy|valeur\s+(e|é)nerg|calories?/i,
  fat: /mati[eéè]res?\s+grasses|lipides|graisses|\bfat\b|total\s+fat/i,
  fatNot: /satur|dont|of which|trans|mono|poly/i,
  carbs: /glucides|carbo|hydrates\s+de\s+carbone/i,
  carbsNot: /dont|of which|sucres|sugars|polyols|amidon/i,
  sugar: /sucres|sugars/i,
  protein: /prot(e|é|i)ines?|protein/i,
  salt: /\bsel\b|\bsalt\b|sodium/i,
};

export function parseLabel(raw: string): LabelValues {
  const text = clean(raw);
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const out: LabelValues = {
    kcal: null,
    protein: null,
    carbs: null,
    fat: null,
    sugar: null,
    salt: null,
    per: /100\s*m[lI1]\b/i.test(text) && !/100\s*g\b/i.test(text) ? "ml" : "g",
    serving: null,
    name: "",
    check: "partial",
  };
  const tok: Record<"fat" | "carbs" | "sugar" | "protein" | "salt", string | null> = {
    fat: null,
    carbs: null,
    sugar: null,
    protein: null,
    salt: null,
  };
  let sodium = false;
  for (const [i, line] of lines.entries()) {
    const low = line.toLowerCase();
    // Energy: kcal wins; kJ alone is converted. The value may sit on the next line.
    if (out.kcal == null && (KEYS.energy.test(line) || /kcal/i.test(line))) {
      const look = line + " " + (lines[i + 1] ?? "");
      const kc = look.match(/(\d+(?:\.\d+)?)\s*k?\s*cal/i);
      const kj = look.match(/(\d+(?:\.\d+)?)\s*kj/i);
      if (kc) out.kcal = Number(kc[1]);
      else if (kj) out.kcal = Math.round(Number(kj[1]) / 4.184);
      continue;
    }
    const at = (re: RegExp) => {
      const m = low.match(re);
      return m ? (m.index ?? 0) + m[0].length : -1;
    };
    if (tok.fat == null && KEYS.fat.test(line) && !KEYS.fatNot.test(line)) {
      tok.fat = token(line, at(KEYS.fat));
      continue;
    }
    if (tok.carbs == null && KEYS.carbs.test(line) && !KEYS.carbsNot.test(line)) {
      tok.carbs = token(line, at(KEYS.carbs));
      continue;
    }
    if (tok.sugar == null && KEYS.sugar.test(line)) {
      tok.sugar = token(line, at(KEYS.sugar));
      continue;
    }
    if (tok.protein == null && KEYS.protein.test(line)) {
      tok.protein = token(line, at(KEYS.protein));
      continue;
    }
    if (tok.salt == null && KEYS.salt.test(line)) {
      tok.salt = token(line, at(KEYS.salt));
      sodium = /sodium/i.test(line);
      continue;
    }
    if (out.serving == null) {
      const s = line.match(
        /(?:portion|serving(?:\s+size)?|par\s+portion|pour\s+une?\s+portion|1\s+portion)\D{0,12}(\d+(?:\.\d+)?)\s*(g|ml)\b/i,
      );
      if (s) out.serving = Number(s[1]);
    }
  }
  // Pick the reading of each number that best fits the calories (4 kcal/g protein and carbs, 9 fat) and
  // the label's own limits (it's per 100: together they can't pass 100; sugar sits inside carbs).
  const cs = (k: keyof typeof tok, max = 100) => (tok[k] ? readings(tok[k]!, max) : []);
  const P = cs("protein"),
    C = cs("carbs"),
    F = cs("fat");
  let best: { p: Cand | null; c: Cand | null; f: Cand | null; score: number } = {
    p: null,
    c: null,
    f: null,
    score: Infinity,
  };
  for (const p of P.length ? P : [null])
    for (const c of C.length ? C : [null])
      for (const f of F.length ? F : [null]) {
        const sum = (p?.v ?? 0) + (c?.v ?? 0) + (f?.v ?? 0);
        if (sum > 101) continue;
        const pen = (p?.pen ?? 0) + (c?.pen ?? 0) + (f?.pen ?? 0);
        const fit =
          out.kcal && p && c && f ? Math.abs(out.kcal - (p.v * 4 + c.v * 4 + f.v * 9)) / Math.max(out.kcal, 40) : 0;
        const score = fit * 10 + pen;
        if (score < best.score) best = { p, c, f, score };
      }
  out.protein = best.p?.v ?? null;
  out.carbs = best.c?.v ?? null;
  out.fat = best.f?.v ?? null;
  const pick = (k: keyof typeof tok, max: number) => cs(k, max).sort((a, b) => a.pen - b.pen)[0]?.v ?? null;
  out.sugar = pick("sugar", out.carbs ?? 100);
  const salt = pick("salt", 20);
  out.salt = salt != null && sodium ? Math.round(salt * 2.5 * 100) / 100 : salt;
  if (out.kcal == null && out.protein != null && out.carbs != null && out.fat != null)
    out.kcal = Math.round(out.protein * 4 + out.carbs * 4 + out.fat * 9);
  const have = [out.kcal, out.protein, out.carbs, out.fat].filter((x) => x != null).length;
  if (have === 4) {
    const est = out.protein! * 4 + out.carbs! * 4 + out.fat! * 9;
    out.check = Math.abs(est - out.kcal!) <= Math.max(25, out.kcal! * 0.2) ? "ok" : "off";
  }
  return out;
}

/** Barcodes: EAN-13 / UPC check digit, so a misread is caught before it's looked up. */
export function validBarcode(code: string): boolean {
  const d = code.replace(/\D/g, "");
  if (![8, 12, 13, 14].includes(d.length)) return false;
  const digits = d.split("").map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((t, x, i) => t + x * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** Where a barcode was registered: 619 is Tunisia. */
export function origin(code: string): string {
  const p = Number(code.replace(/\D/g, "").padStart(13, "0").slice(0, 3));
  if (p === 619) return "Tunisia";
  if (p >= 300 && p <= 379) return "France";
  if (p === 611) return "Morocco";
  if (p === 613) return "Algeria";
  if (p >= 400 && p <= 440) return "Germany";
  if (p >= 800 && p <= 839) return "Italy";
  if (p >= 840 && p <= 849) return "Spain";
  if (p === 869) return "Turkey";
  if (p <= 139) return "USA or Canada";
  return "";
}

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { validBarcode } from "./label";

// The live barcode scanner: the camera's own detector where the browser has one (Chrome, Android, recent
// Safari on Mac), ZXing everywhere else (iPhone Safari, Firefox). Only codes with a valid check digit count,
// and the same code must be read twice in a row, so a blurry misread never gets looked up.

type Detector = { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> };
const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];

async function nativeDetector(): Promise<Detector | null> {
  const D = (
    window as unknown as {
      BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> };
    }
  ).BarcodeDetector;
  if (!D) return null;
  try {
    const f = (await D.getSupportedFormats?.()) ?? FORMATS;
    if (!f.includes("ean_13")) return null;
    return new D({ formats: FORMATS });
  } catch {
    return null;
  }
}

async function zxing() {
  const [{ BrowserMultiFormatReader }, lib] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
  const hints = new Map();
  hints.set(lib.DecodeHintType.POSSIBLE_FORMATS, [
    lib.BarcodeFormat.EAN_13,
    lib.BarcodeFormat.EAN_8,
    lib.BarcodeFormat.UPC_A,
    lib.BarcodeFormat.UPC_E,
  ]);
  hints.set(lib.DecodeHintType.TRY_HARDER, true);
  return new BrowserMultiFormatReader(hints);
}

/** A fast reader for the live camera on phones without a built-in detector (iPhone): only the strip inside
 * the frame is read, shrunk to a small size, so an old phone reads several frames a second. */
async function stripReader() {
  const [{ HTMLCanvasElementLuminanceSource }, lib] = await Promise.all([
    import("@zxing/browser"),
    import("@zxing/library"),
  ]);
  const mk = (hard: boolean) => {
    const h = new Map();
    h.set(lib.DecodeHintType.POSSIBLE_FORMATS, [
      lib.BarcodeFormat.EAN_13,
      lib.BarcodeFormat.EAN_8,
      lib.BarcodeFormat.UPC_A,
      lib.BarcodeFormat.UPC_E,
    ]);
    if (hard) h.set(lib.DecodeHintType.TRY_HARDER, true);
    return { r: new lib.MultiFormatOneDReader(h), h };
  };
  const fast = mk(false),
    hard = mk(true);
  const c = document.createElement("canvas");
  const g = c.getContext("2d", { willReadFrequently: true })!;
  let n = 0;
  return (v: HTMLVideoElement): string | null => {
    const vw = v.videoWidth,
      vh = v.videoHeight;
    if (!vw || !vh) return null;
    // The frame on screen, mapped onto the camera picture (the video fills the screen, cropped at the edges).
    const box = v.getBoundingClientRect();
    const k = Math.max(box.width / vw, box.height / vh);
    const fw = (Math.min(box.width * 0.78, 420) * 1.15) / k,
      fh = (Math.min(box.width * 0.42, 220) * 1.3) / k;
    const sx = Math.max(0, (vw - fw) / 2),
      sy = Math.max(0, (vh - fh) / 2),
      sw = Math.min(vw, fw),
      sh = Math.min(vh, fh);
    const W = 720,
      H = Math.round((W * sh) / sw);
    c.width = W;
    c.height = H;
    g.drawImage(v, sx, sy, sw, sh, 0, 0, W, H);
    const use = ++n % 3 === 0 ? hard : fast;
    try {
      const bmp = new lib.BinaryBitmap(new lib.HybridBinarizer(new HTMLCanvasElementLuminanceSource(c)));
      return use.r.decode(bmp, use.h).getText();
    } catch {
      return null;
    }
  };
}

/** Reads a barcode from a photo (for when the live camera isn't allowed). */
export async function scanPhoto(file: File): Promise<string | null> {
  const bmp = await createImageBitmap(file);
  const nat = await nativeDetector();
  if (nat) {
    try {
      const r = await nat.detect(bmp);
      const v = r.map((x) => x.rawValue).find(validBarcode);
      if (v) return v;
    } catch {
      /* fall through */
    }
  }
  const reader = await zxing();
  const c = document.createElement("canvas");
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  c.width = bmp.width * k;
  c.height = bmp.height * k;
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  try {
    const r = reader.decodeFromCanvas(c);
    return validBarcode(r.getText()) ? r.getText() : null;
  } catch {
    return null;
  }
}

export function LiveScanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState("Starting the camera…");
  const [torch, setTorch] = useState<null | boolean>(null);
  const stream = useRef<MediaStream | null>(null);
  useEffect(() => {
    let alive = true,
      raf = 0,
      last = "";
    const done = (code: string) => {
      if (!validBarcode(code)) return;
      if (code !== last) {
        last = code;
        return;
      } // seen once: wait for a second read
      alive = false;
      navigator.vibrate?.(40);
      onCode(code);
    };
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
            advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet],
          },
          audio: false,
        });
        if (!alive) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.current = s;
        const track = s.getVideoTracks()[0];
        const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
        if (caps.torch) setTorch(false);
        const v = video.current!;
        v.srcObject = s;
        await v.play();
        setMsg("Hold the barcode inside the frame");
        const nat = await nativeDetector();
        if (nat) {
          const loop = async () => {
            if (!alive) return;
            try {
              const r = await nat.detect(v);
              for (const x of r) done(x.rawValue);
            } catch {
              /* frame not ready */
            }
            if (alive) raf = window.setTimeout(loop, 120) as unknown as number;
          };
          void loop();
        } else {
          const read = await stripReader();
          const loop = () => {
            if (!alive) return;
            const code = read(v);
            if (code) done(code);
            if (alive) raf = window.setTimeout(loop, 60) as unknown as number;
          };
          loop();
        }
      } catch (e) {
        setMsg(
          (e as Error).name === "NotAllowedError"
            ? "Camera access is off. Allow it in the browser settings, or use a photo."
            : "No camera here. Use a photo of the barcode, or type the numbers.",
        );
      }
    })();
    return () => {
      alive = false;
      clearTimeout(raf);
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, [onCode]);
  async function toggleTorch() {
    const t = stream.current?.getVideoTracks()[0];
    if (!t) return;
    try {
      await t.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      /* not supported */
    }
  }
  return (
    <div className="scanner" role="dialog" aria-label="Scan a barcode">
      <video ref={video} playsInline muted autoPlay />
      <div className="scan-frame">
        <span />
      </div>
      <div className="scan-bar">
        <span className="scan-msg">{msg}</span>
        {/* The camera can't read it? The numbers under the bars work just as well. */}
        <form
          className="scan-type"
          onSubmit={(ev) => {
            ev.preventDefault();
            const c = typed.replace(/\D/g, "");
            if (c.length >= 8) onCode(c);
          }}
        >
          <input
            className="input"
            inputMode="numeric"
            placeholder="Or type the numbers"
            aria-label="Barcode numbers"
            value={typed}
            onChange={(ev) => setTyped(ev.target.value)}
          />
          <button className="btn dark" disabled={typed.replace(/\D/g, "").length < 8}>
            Look up
          </button>
        </form>
        <span style={{ display: "flex", gap: 8 }}>
          {torch != null && (
            <button type="button" className="icon-btn" onClick={toggleTorch} aria-label="Torch" aria-pressed={torch}>
              <Icon name="bolt" size={18} />
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </span>
      </div>
    </div>
  );
}

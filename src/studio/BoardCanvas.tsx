import { useCallback, useEffect, useRef, useState } from "react";
import { CaptureUpdateAction, Excalidraw, getSceneVersion, reconcileElements } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { AppState, BinaryFileData, BinaryFiles, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { OrderedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { RemoteExcalidrawElement } from "@excalidraw/excalidraw/data/reconcile";

// Excalidraw's fonts come from HQ itself, never a font CDN.
(window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = `${window.location.origin}/excalidraw/`;

export interface BoardData { elements: unknown[]; files: Record<string, BinaryFileData>; rev: number }
export interface BoardSource {
  load(): Promise<BoardData>;
  save(elements: unknown[], files: Record<string, BinaryFileData>): Promise<number>;
  readOnly?: boolean;
}

const SAVE_AFTER = 900, POLL = 3000;

/**
 * One whiteboard. Saves a moment after you stop drawing; every few seconds it checks whether someone with
 * the link drew too, and merges element by element, so nobody's strokes are lost.
 */
export default function BoardCanvas({ source, onStatus }: { source: BoardSource; onStatus?: (s: string) => void }) {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const [initial, setInitial] = useState<BoardData | null>(null);
  const [err, setErr] = useState("");
  const rev = useRef(0);
  const saved = useRef(0);
  const dirty = useRef(false);
  const saving = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const knownFiles = useRef<Set<string>>(new Set());

  useEffect(() => {
    source.load().then((b) => { rev.current = b.rev; knownFiles.current = new Set(Object.keys(b.files)); setInitial(b); }).catch((e) => setErr(String(e.message ?? e)));
  }, [source]);

  const pull = useCallback(async () => {
    if (!api) return;
    const b = await source.load();
    const merged = reconcileElements(api.getSceneElementsIncludingDeleted(), b.elements as RemoteExcalidrawElement[], api.getAppState());
    api.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.NEVER });
    const fresh = Object.values(b.files).filter((f) => !knownFiles.current.has(f.id));
    if (fresh.length) { api.addFiles(fresh); fresh.forEach((f) => knownFiles.current.add(f.id)); }
    rev.current = b.rev;
    saved.current = getSceneVersion(merged);
  }, [api, source]);

  const save = useCallback(async () => {
    if (!api || saving.current || source.readOnly) return;
    saving.current = true; dirty.current = false; onStatus?.("Saving…");
    try {
      const elements = api.getSceneElementsIncludingDeleted();
      const version = getSceneVersion(elements);
      const before = rev.current;
      const next = await source.save(elements as unknown[], api.getFiles() as Record<string, BinaryFileData>);
      saved.current = version; rev.current = next;
      Object.keys(api.getFiles()).forEach((id) => knownFiles.current.add(id));
      if (next !== before + 1) await pull();
      onStatus?.("Saved");
    } catch (e) {
      onStatus?.("Not saved: " + ((e as Error).message ?? "error")); dirty.current = true;
    } finally {
      saving.current = false;
      if (dirty.current) timer.current = window.setTimeout(() => void save(), SAVE_AFTER * 3);
    }
  }, [api, source, pull, onStatus]);

  const onChange = useCallback((elements: readonly OrderedExcalidrawElement[], _s: AppState, files: BinaryFiles) => {
    if (!api || source.readOnly) return;
    const newFile = Object.keys(files).some((id) => !knownFiles.current.has(id));
    if (getSceneVersion(elements) === saved.current && !newFile) return;
    dirty.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), SAVE_AFTER);
  }, [api, save, source.readOnly]);

  useEffect(() => {
    if (!api) return;
    saved.current = getSceneVersion(api.getSceneElementsIncludingDeleted());
    const id = window.setInterval(() => {
      if (saving.current || dirty.current || document.hidden) return;
      source.load().then((b) => (b.rev > rev.current ? pull() : undefined)).catch(() => undefined);
    }, POLL);
    return () => window.clearInterval(id);
  }, [api, source, pull]);

  useEffect(() => () => { window.clearTimeout(timer.current); if (dirty.current) void save(); }, [save]);

  if (err) return <p className="err">{err}</p>;
  if (!initial) return <p className="label" style={{ padding: 20 }}>Opening the board…</p>;
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <Excalidraw
        excalidrawAPI={setApi}
        viewModeEnabled={source.readOnly}
        initialData={{
          elements: initial.elements as OrderedExcalidrawElement[],
          files: initial.files,
          appState: { viewBackgroundColor: "#ffffff", currentItemRoughness: 0, currentItemFontFamily: 2, currentItemStrokeColor: "#0a0a0a", currentItemStrokeWidth: 1 },
          scrollToContent: true,
        }}
        onChange={onChange}
        theme="light"
        UIOptions={{ canvasActions: { changeViewBackgroundColor: false, toggleTheme: false, loadScene: false, saveToActiveFile: false, clearCanvas: false, export: false, saveAsImage: true } }}
      />
    </div>
  );
}

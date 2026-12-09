import { useEffect, useRef, useState, type ReactNode } from "react";

/** The one side panel. Esc and the veil close it. */
export function Sheet({
  title,
  onClose,
  children,
  foot,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  foot?: ReactNode;
}) {
  // On a phone the panel comes up from the bottom; pull its top down to close it.
  const panel = useRef<HTMLElement>(null);
  const drag = useRef<{ y: number; dy: number } | null>(null);
  const start = (e: React.PointerEvent) => {
    if (window.innerWidth > 760 || (e.target as HTMLElement).closest("button, input, select, textarea, a")) return;
    drag.current = { y: e.clientY, dy: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !panel.current) return;
    d.dy = Math.max(0, e.clientY - d.y);
    panel.current.style.transform = `translateY(${d.dy}px)`;
    panel.current.style.transition = "none";
  };
  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !panel.current) return;
    panel.current.style.transition = "transform 0.2s ease-out";
    if (d.dy > 110) {
      panel.current.style.transform = "translateY(100%)";
      setTimeout(onClose, 180);
    } else panel.current.style.transform = "";
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <>
      <div className="veil" onClick={onClose} />
      <aside ref={panel} className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-head" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
          <span className="sheet-grab" aria-hidden="true" />
          <h2>{title}</h2>
          <button type="button" className="btn small" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
        {foot && <div className="sheet-foot">{foot}</div>}
      </aside>
    </>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Seg<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { id: T; name: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          type="button"
          key={o.id}
          className={o.id === value ? "on" : ""}
          aria-pressed={o.id === value}
          onClick={() => onChange(o.id)}
        >
          {o.name}
        </button>
      ))}
    </div>
  );
}

/** A delete (or any undoable-only-by-hand action) that needs a second tap within 4 seconds. */
export function Confirm({
  onConfirm,
  children = "Delete",
  className = "btn",
  ask = "Tap again to delete",
}: {
  onConfirm: () => void | Promise<void>;
  children?: ReactNode;
  className?: string;
  ask?: string;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      className={className}
      style={armed ? { borderColor: "var(--danger)", color: "var(--danger)" } : undefined}
      onClick={async () => {
        if (armed) {
          setArmed(false);
          await onConfirm();
        } else setArmed(true);
      }}
    >
      {armed ? ask : children}
    </button>
  );
}

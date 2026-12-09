import { useEffect, useState, type ReactNode } from "react";

/** The one side panel. Esc and the veil close it. */
export function Sheet({ title, onClose, children, foot }: { title: string; onClose: () => void; children: ReactNode; foot?: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <>
      <div className="veil" onClick={onClose} />
      <aside className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="btn small" onClick={onClose}>Close</button>
        </div>
        {children}
        {foot && <div className="sheet-foot">{foot}</div>}
      </aside>
    </>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; name: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button type="button" key={o.id} className={o.id === value ? "on" : ""} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.name}</button>
      ))}
    </div>
  );
}

/** A delete (or any undoable-only-by-hand action) that needs a second tap within 4 seconds. */
export function Confirm({ onConfirm, children = "Delete", className = "btn", ask = "Tap again to delete" }: { onConfirm: () => void | Promise<void>; children?: ReactNode; className?: string; ask?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  return (
    <button type="button" className={className} style={armed ? { borderColor: "var(--danger)", color: "var(--danger)" } : undefined}
      onClick={async () => { if (armed) { setArmed(false); await onConfirm(); } else setArmed(true); }}>
      {armed ? ask : children}
    </button>
  );
}

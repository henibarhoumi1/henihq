import { useCollision, useNoteActions } from "./api";
import { label, type Note } from "./model";

export function Collision({ byId, onOpen }: { byId: Record<string, Note>; onOpen?: (id: string) => void }) {
  const c = useCollision().data;
  const act = useNoteActions();
  const a = c ? byId[c.a] : null,
    b = c ? byId[c.b] : null;
  if (!a || !b)
    return (
      <div className="card soft" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="label violet">Today's collision</div>
        <p style={{ margin: 0, fontSize: 14 }}>
          Once you have notes written a couple of months apart, two of them that belong together show up here each day.
        </p>
      </div>
    );
  const when = (n: Note) =>
    new Date(n.created_at).toLocaleDateString("en-GB", { month: "long", year: "numeric" }).toUpperCase();
  return (
    <div className="card soft" style={{ display: "flex", flexDirection: "column", gap: 12, padding: 22 }}>
      <div className="label violet">Today's collision</div>
      {[a, b].map((n) => (
        <button
          key={n.id}
          type="button"
          onClick={() => onOpen?.(n.id)}
          style={{
            border: 0,
            background: "none",
            padding: 0,
            textAlign: "left",
            display: "flex",
            flexDirection: "column",
            gap: 4,
          }}
        >
          <span style={{ fontSize: 18, lineHeight: 1.35 }}>“{label(n)}”</span>
          <span className="label violet">
            {when(n)} · {n.kind}
          </span>
        </button>
      ))}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <b style={{ fontSize: 14, marginRight: "auto" }}>Written far apart. Link them?</b>
        <button type="button" className="btn small dark" onClick={() => act.link(a.id, b.id)}>
          Link
        </button>
        <button type="button" className="btn small" onClick={() => act.link(a.id, b.id, "dismissed")}>
          Not related
        </button>
      </div>
    </div>
  );
}

import { Icon } from "@/components/Icon";

export interface LinkRow {
  id: string;
  name: string;
  url: string;
  icon: string;
  position: number;
}

export const store = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem("hq.tools." + k);
      return v ? (JSON.parse(v) as T) : d;
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem("hq.tools." + k, JSON.stringify(v));
    } catch {
      /* storage off */
    }
  },
};

export function Card({
  id,
  title,
  icon,
  children,
  wide,
}: {
  id?: string;
  title: string;
  icon: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <section id={id} className={"panel tool" + (wide ? " wide" : "")}>
      <div className="pill-head">
        <h2 style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <Icon name={icon} size={19} />
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

// ── Clock ────────────────────────────────────────────────────────────────────────────────────────
export const ZONES = [
  ["Paris", "Europe/Paris"],
  ["London", "Europe/London"],
  ["Dubai", "Asia/Dubai"],
  ["New York", "America/New_York"],
  ["Los Angeles", "America/Los_Angeles"],
];

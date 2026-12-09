// Every piece of HQ's visual system on one page, so a change can be checked at a glance. Not in the menu:
// open /styleguide.
import { Empty } from "@/components/Empty";
import { Icon } from "@/components/Icon";
import { Thumb } from "@/components/Thumb";

const COLORS = [
  ["--ink", "Main text"],
  ["--label", "Secondary text"],
  ["--lilac", "Accent: selected, tappable"],
  ["--violet", "Focus, strong end of bars"],
  ["--mint", "Good news"],
  ["--danger", "Problems"],
  ["--p1", "Pastel 1"],
  ["--p2", "Pastel 2"],
  ["--p3", "Pastel 3"],
  ["--p4", "Pastel 4"],
  ["--p5", "Pastel 5"],
  ["--p6", "Pastel 6"],
] as const;
const TYPE = [
  ["--t-title", "Page title"],
  ["--t-6", "Hero number 44"],
  ["--t-5", "Card number 28"],
  ["--t-4", "Section title 20"],
  ["--t-3", "Body 16"],
  ["--t-2", "Secondary 14"],
  ["--t-1", "Caption 12"],
] as const;

export function StyleGuide() {
  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">HQ</div>
          <h1 className="big">Style guide</h1>
          <p className="lede">The rules every screen is built from. The build fails if a screen breaks them.</p>
        </div>
      </div>

      <section className="panel">
        <h2 className="sec">Colour roles</h2>
        <div className="layout-grid">
          {COLORS.map(([v, name]) => (
            <div key={v} style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <i
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  background: `var(${v})`,
                  border: "1px solid var(--line)",
                }}
              />
              <span>
                <b style={{ display: "block" }}>{name}</b>
                <span className="small mono">{v}</span>
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2 className="sec">Type scale</h2>
        {TYPE.map(([v, name]) => (
          <div
            key={v}
            style={{
              fontSize: `var(${v})`,
              fontWeight: v === "--t-3" || v === "--t-2" || v === "--t-1" ? 400 : 700,
              letterSpacing: "-0.02em",
            }}
          >
            {name}
          </div>
        ))}
        <p className="small">Weights: 400 text, 600 emphasis, 700 titles and numbers.</p>
      </section>

      <section className="panel">
        <h2 className="sec">Buttons, chips, tags</h2>
        <div className="row-actions">
          <button type="button" className="btn dark">
            Primary
          </button>
          <button type="button" className="btn">
            Secondary
          </button>
          <button type="button" className="btn line">
            Accent
          </button>
          <button type="button" className="btn" disabled>
            Not now
          </button>
          <button type="button" className="btn small">
            Small
          </button>
        </div>
        <div className="chips">
          <span className="chip on">Selected</span>
          <span className="chip">Chip</span>
          <span className="tag">Tag</span>
          <span className="tag up">Good</span>
          <span className="tag down">Late</span>
        </div>
        <div className="seg" role="group">
          <button type="button" className="on">
            On
          </button>
          <button type="button">Off</button>
          <button type="button">Off</button>
        </div>
      </section>

      <div className="stats" style={{ ["--cols" as string]: 3 }}>
        <div>
          <span className="label">Stat</span>
          <span className="stat">12,480</span>
          <span className="small">a line under it</span>
        </div>
        <div>
          <span className="label">Good</span>
          <span className="stat" style={{ color: "var(--mint)" }}>
            +4,200
          </span>
          <span className="small">coming in</span>
        </div>
        <div>
          <span className="label">Problem</span>
          <span className="stat" style={{ color: "var(--danger)" }}>
            −320
          </span>
          <span className="small">late</span>
        </div>
      </div>

      <section className="panel">
        <h2 className="sec">Rows and identity</h2>
        {["Instagram", "Lumen Agency", "Bank"].map((n, i) => (
          <div key={n} className="row">
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <Thumb name={n} url={i === 0 ? "https://instagram.com" : undefined} size={40} />
              <div className="r-main">
                <div className="r-title">{n}</div>
                <div className="r-sub">Secondary line in lilac</div>
              </div>
            </div>
            <Icon name="chevron" size={16} />
          </div>
        ))}
      </section>

      <section className="panel">
        <h2 className="sec">Form</h2>
        <div className="grid2">
          <label className="field">
            <span>Label</span>
            <input className="input" placeholder="Placeholder" />
          </label>
          <label className="field">
            <span>Select</span>
            <select className="input">
              <option>One</option>
            </select>
          </label>
        </div>
      </section>

      <Empty icon="star" title="Empty state">
        What this place is for, in one or two lines, and the one thing to do first.
      </Empty>
      <div className="layout-grid">
        <div className="card">A card</div>
        <button type="button" className="add-tile">
          + Add tile
          <span>Sits in the grid so a short list never floats.</span>
        </button>
      </div>
    </>
  );
}

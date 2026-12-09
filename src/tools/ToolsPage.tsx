import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { ClockFace, timeIn, useNow } from "./Clock";
import { QuickLinks } from "./links";
import { Focus, Stopwatch } from "./timers";
import { Calculator, Converter, Vat, DayRate, Split, Dates } from "./calculators";
import { Scratch, Caption, Passwords } from "./writing";
import { ZONES } from "./ui";

export function ToolsPage() {
  const loc = useLocation();
  useEffect(() => {
    if (loc.hash) document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [loc.hash]);
  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Every day</div>
          <h1 className="big">Tools</h1>
        </div>
      </div>
      <div className="tools-top">
        <Clocks />
        <div className="desk-only">
          <QuickLinks />
        </div>
      </div>
      <div className="tools-grid">
        <Calculator />
        <Focus />
        <Converter />
        <Vat />
        <DayRate />
        <Scratch />
        <Split />
        <Dates />
        <Stopwatch />
        <Caption />
        <Passwords />
      </div>
    </>
  );
}

function Clocks() {
  const now = useNow(true);
  return (
    <section className="panel" style={{ flexDirection: "row", alignItems: "center", gap: 22, flexWrap: "wrap" }}>
      <ClockFace size={150} />
      <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0, flex: 1 }}>
        <span className="label">Tunis</span>
        <span className="num" style={{ fontSize: 44, fontWeight: 700, letterSpacing: "-0.04em", lineHeight: 1 }}>
          {timeIn(now)}
          <span style={{ fontSize: 20, marginLeft: 4 }}>{String(now.getSeconds()).padStart(2, "0")}</span>
        </span>
        <span style={{ fontWeight: 600 }}>
          {now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        </span>
        <div style={{ display: "flex", gap: "6px 14px", flexWrap: "wrap", marginTop: 8 }}>
          {ZONES.map(([n, tz]) => (
            <span key={tz} className="small num">
              <b>{timeIn(now, tz)}</b> {n}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

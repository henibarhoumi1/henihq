import { useState } from "react";
import { Confirm, Field, Seg, Sheet } from "@/components/Sheet";
import { iso } from "@/lib/money";
import { useBodyActions, type CardioRow } from "./api";
import { burned, CARDIO, cardioMet, type CardioKind, type Intensity } from "./model";

/** Log cardio: what, how long, how far, how hard. Calories burned are worked out from your weight. */
export function CardioSheet({
  row,
  weight,
  onClose,
}: {
  row?: CardioRow | null;
  weight: number | null;
  onClose: () => void;
}) {
  const act = useBodyActions();
  const [kind, setKind] = useState<CardioKind>(row?.kind ?? "run");
  const [minutes, setMinutes] = useState(row?.minutes ?? 30);
  const [km, setKm] = useState<number | null>(row?.distance_km ?? null);
  const [intensity, setIntensity] = useState<Intensity>(row?.intensity ?? "moderate");
  const [day, setDay] = useState(row?.day ?? iso(new Date()));
  const [note, setNote] = useState(row?.note ?? "");
  const kg = weight ?? 75;
  const met = cardioMet(kind, intensity, minutes, km);
  const kcal = burned(met, kg, minutes);
  const def = CARDIO.find((c) => c.id === kind)!;
  const pace =
    km && minutes && (kind === "run" || kind === "walk")
      ? `${Math.floor(minutes / km)}:${String(Math.round(((minutes / km) % 1) * 60)).padStart(2, "0")} /km`
      : km && minutes
        ? `${Math.round((km / (minutes / 60)) * 10) / 10} km/h`
        : "";
  async function save() {
    await act.cardio({ day, kind, minutes, distance_km: def.distance ? km : null, intensity, kcal, note }, row?.id);
    onClose();
  }
  return (
    <Sheet
      title={row ? "Cardio" : "Log cardio"}
      onClose={onClose}
      foot={
        <>
          {row && (
            <Confirm
              onConfirm={async () => {
                await act.uncardio(row.id);
                onClose();
              }}
            />
          )}
          <button type="button" className="btn dark" onClick={save}>
            Save · {kcal} kcal
          </button>
        </>
      }
    >
      <div className="chips" role="group" aria-label="Activity">
        {CARDIO.map((c) => (
          <button
            key={c.id}
            type="button"
            className={"chip" + (kind === c.id ? " on" : "")}
            onClick={() => setKind(c.id)}
          >
            {c.name}
          </button>
        ))}
      </div>
      <Field label={`Minutes · ${minutes}`}>
        <input
          type="range"
          min={5}
          max={180}
          step={5}
          value={minutes}
          onChange={(e) => setMinutes(Number(e.target.value))}
          aria-label="Minutes"
        />
      </Field>
      <div className="grid2">
        <Field label="Minutes, exactly">
          <input
            className="input num"
            inputMode="decimal"
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value) || 0)}
          />
        </Field>
        {def.distance ? (
          <Field label="Distance (km, optional)">
            <input
              className="input num"
              inputMode="decimal"
              value={km ?? ""}
              onChange={(e) => setKm(e.target.value ? Number(e.target.value.replace(",", ".")) : null)}
            />
          </Field>
        ) : (
          <Field label="Day">
            <input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          </Field>
        )}
      </div>
      {!(km && (kind === "run" || kind === "walk")) && (
        <Field label="How hard">
          <Seg
            label="How hard"
            value={intensity}
            onChange={setIntensity}
            options={[
              { id: "easy", name: "Easy" },
              { id: "moderate", name: "Moderate" },
              { id: "hard", name: "Hard" },
            ]}
          />
        </Field>
      )}
      {def.distance && (
        <Field label="Day">
          <input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
      )}
      <div
        className="card soft"
        style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}
      >
        <span>
          <span className="stat" style={{ color: "var(--violet-ink)" }}>
            {kcal}
          </span>{" "}
          <span className="small">kcal burned</span>
        </span>
        <span className="small">
          {pace && `${pace} · `}
          {met} MET × {kg} kg{weight ? "" : " (set your weight in Nutrition)"}
        </span>
      </div>
      <Field label="Note">
        <input
          className="input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Corniche, La Marsa"
        />
      </Field>
    </Sheet>
  );
}

export const cardioName = (k: CardioKind) => CARDIO.find((c) => c.id === k)?.name ?? k;

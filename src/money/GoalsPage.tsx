import { useState } from "react";
import { Confirm, Field, Sheet } from "@/components/Sheet";
import { useGoals, useRemove, useSave, type Goal } from "@/lib/api";
import { fmt, goalPace, iso, neededMonthly } from "@/lib/money";

export function GoalsPage() {
  const { data } = useGoals();
  const [edit, setEdit] = useState<Goal | null | "new">(null);
  const [add, setAdd] = useState<Goal | null>(null);
  const today = iso(new Date());
  const goals = data?.goals ?? [];
  const moves = data?.moves ?? [];
  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">Money</div>
          <h1 className="big">Goals</h1>
          <p className="lede">What you're saving for, how far along it is, and when you'll get there at this pace.</p>
        </div>
        <button type="button" className="btn dark" onClick={() => setEdit("new")}>
          New goal
        </button>
      </div>
      {goals.length === 0 && <p className="empty">No goals yet.</p>}
      <div style={{ display: "flex", flexDirection: "column" }}>
        {goals.map((g) => {
          const gm = moves.filter((m) => m.goal_id === g.id);
          const saved = gm.reduce((s, m) => s + m.amount, 0);
          const pace = goalPace(g.target, saved, gm, today);
          const need = neededMonthly(pace.left, g.target_on, today);
          const pct = Math.min(100, Math.round((saved / g.target) * 100));
          return (
            <div
              key={g.id}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 10,
                padding: "22px 0",
                borderBottom: "1px solid var(--hair)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 16,
                  flexWrap: "wrap",
                  alignItems: "baseline",
                }}
              >
                <button
                  type="button"
                  onClick={() => setEdit(g)}
                  style={{
                    border: 0,
                    background: "none",
                    padding: 0,
                    fontSize: 22,
                    fontWeight: 700,
                    letterSpacing: "-0.02em",
                  }}
                >
                  {g.title}
                </button>
                <span className="num" style={{ fontSize: 18 }}>
                  <b>{fmt(saved)}</b> / {fmt(g.target)} TND · {pct}%
                </span>
              </div>
              <div className="bar" style={{ height: 8 }}>
                <i style={{ width: `${pct}%` }} />
              </div>
              <div
                style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", fontSize: 14 }}
              >
                <span>
                  {pace.left === 0
                    ? "Reached."
                    : pace.eta
                      ? `At this pace: ${new Date(pace.eta).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}.`
                      : "No pace yet."}
                  {need != null &&
                    ` Needs ${fmt(need)} a month to make ${new Date(g.target_on!).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}.`}
                  {g.auto_pct > 0 && ` ${g.auto_pct}% of each payment.`}
                </span>
                <button type="button" className="btn small line" onClick={() => setAdd(g)}>
                  Add or take out
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {edit && <GoalSheet goal={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
      {add && <MoveSheet goal={add} onClose={() => setAdd(null)} />}
    </>
  );
}

function GoalSheet({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
  const save = useSave("goals");
  const remove = useRemove("goals");
  const [g, setG] = useState<Partial<Goal>>(goal ?? { title: "", target: 0, target_on: null, auto_pct: 0, note: "" });
  const [err, setErr] = useState("");
  async function submit() {
    if (!g.title?.trim() || !(Number(g.target) > 0)) return setErr("A name and a target.");
    await save.mutateAsync({
      id: g.id,
      title: g.title.trim(),
      target: Number(g.target),
      target_on: g.target_on || null,
      auto_pct: Number(g.auto_pct) || 0,
      note: g.note ?? "",
    });
    onClose();
  }
  return (
    <Sheet
      title={goal ? goal.title : "New goal"}
      onClose={onClose}
      foot={
        <>
          {goal && (
            <Confirm
              onConfirm={async () => {
                await remove.mutateAsync(goal.id);
                onClose();
              }}
            />
          )}
          <button type="button" className="btn dark" onClick={submit}>
            Save
          </button>
        </>
      }
    >
      <Field label="Name">
        <input
          className="input"
          autoFocus
          value={g.title}
          onChange={(e) => setG({ ...g, title: e.target.value })}
          placeholder="Emergency fund"
        />
      </Field>
      <div className="grid2">
        <Field label="Target (TND)">
          <input
            className="input num"
            inputMode="decimal"
            value={g.target || ""}
            onChange={(e) => setG({ ...g, target: Number(e.target.value) || 0 })}
          />
        </Field>
        <Field label="By (optional)">
          <input
            className="input"
            type="date"
            value={g.target_on ?? ""}
            onChange={(e) => setG({ ...g, target_on: e.target.value || null })}
          />
        </Field>
      </div>
      <Field label="Share of each payment, suggested (%)">
        <input
          className="input num"
          inputMode="decimal"
          value={g.auto_pct || ""}
          onChange={(e) => setG({ ...g, auto_pct: Number(e.target.value) || 0 })}
        />
      </Field>
      <Field label="Note">
        <textarea className="input" value={g.note} onChange={(e) => setG({ ...g, note: e.target.value })} />
      </Field>
      {err && <p className="err">{err}</p>}
    </Sheet>
  );
}

function MoveSheet({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const save = useSave("goal_moves");
  const del = useRemove("goal_moves");
  const moves = (useGoals().data?.moves ?? []).filter((m) => m.goal_id === goal.id).reverse();
  const [amount, setAmount] = useState(0);
  const [out, setOut] = useState(false);
  const [on, setOn] = useState(iso(new Date()));
  return (
    <Sheet
      title={goal.title}
      onClose={onClose}
      foot={
        <button
          type="button"
          className="btn dark"
          disabled={!amount}
          onClick={async () => {
            await save.mutateAsync({ goal_id: goal.id, amount: out ? -amount : amount, on_date: on });
            onClose();
          }}
        >
          Save
        </button>
      }
    >
      <div className="seg">
        <button type="button" className={!out ? "on" : ""} onClick={() => setOut(false)}>
          Put in
        </button>
        <button type="button" className={out ? "on" : ""} onClick={() => setOut(true)}>
          Take out
        </button>
      </div>
      <div className="grid2">
        <Field label="Amount (TND)">
          <input
            className="input num"
            autoFocus
            inputMode="decimal"
            value={amount || ""}
            onChange={(e) => setAmount(Number(e.target.value) || 0)}
          />
        </Field>
        <Field label="Date">
          <input className="input" type="date" value={on} onChange={(e) => setOn(e.target.value)} />
        </Field>
      </div>
      {moves.length > 0 && (
        <div className="label" style={{ paddingTop: 10 }}>
          History
        </div>
      )}
      {moves.map((m) => (
        <div key={m.id} className="row" style={{ padding: "10px 0" }}>
          <span>
            {new Date(m.on_date + "T00:00").toLocaleDateString("en-GB", {
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
          </span>
          <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <b className="num">
              {m.amount > 0 ? "+" : ""}
              {fmt(m.amount)}
            </b>
            <Confirm className="btn small" onConfirm={() => del.mutateAsync(m.id)}>
              ×
            </Confirm>
          </span>
        </div>
      ))}
    </Sheet>
  );
}

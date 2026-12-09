import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { fmt, fmtExact, iso } from "@/lib/money";
import { useCheckins, useNotes } from "@/mind/api";
import { useCheckinSave } from "@/mind/checkin";
import { useRecurringSync } from "@/money/recurringSync";
import { useBodyActions, useDayBody, useFoodLog, useProfile } from "@/body/api";
import { sumLog, targets } from "@/body/model";
import { useBurned } from "@/body/burned";
import { Collision } from "@/mind/Collision";
import { must, supabase } from "@/lib/supabase";
import { shortDate, useMoney, weekday } from "@/money/useMoney";
import { useSessions, useWorkouts } from "@/training/api";
import type { useExercises } from "@/training/library";
import { useQueryClient } from "@tanstack/react-query";
import { nextWorkout } from "@/training/model";
import { useStart } from "@/training/start";
import { useContacts, useRows } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Thumb } from "@/components/Thumb";
import { TodayTasks } from "@/todo/TodoPage";
import { useLeads } from "@/work/api";
import { dueContacts, dueLeads } from "@/work/model";

const greet = (d: Date) => {
  const h = Number(d.toLocaleTimeString("en-GB", { hour: "2-digit", hour12: false, timeZone: "Africa/Tunis" }));
  return h < 5 ? "Late night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};

/** Your daily sites, one tap away. */
function LinksStrip() {
  const links = useRows<{ id: string; name: string; url: string; icon: string }>("links", "position", true).data ?? [];
  if (!links.length) return null;
  return (
    <nav className="dock" aria-label="Your daily sites">
      {links.map((l) => (
        <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer">
          <Thumb name={l.name} icon={l.icon} url={l.url} size={48} />
          <span>{l.name}</span>
        </a>
      ))}
      <Link to="/tools" className="dock-edit" aria-label="Edit links">
        <i>
          <Icon name="edit" size={16} />
        </i>
        <span>Edit</span>
      </Link>
    </nav>
  );
}

function useClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function Today() {
  const now = useClock();
  useRecurringSync();
  const m = useMoney();
  const invoices = useQuery({
    queryKey: ["invoices-due"],
    queryFn: async () =>
      must(
        await supabase
          .from("invoices")
          .select("id, number, client, total, currency, due_on, status")
          .eq("kind", "invoice")
          .in("status", ["sent"])
          .order("due_on"),
      ) as {
        id: string;
        number: string;
        client: { name?: string; company?: string };
        total: number;
        currency: string;
        due_on: string | null;
      }[],
  });

  const time = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
  const date = now.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Africa/Tunis",
  });
  const due = invoices.data ?? [];
  const late = due.filter((i) => i.due_on && i.due_on < m.today);
  const bills = m.planned
    .filter((e) => e.kind === "out")
    .sort((a, b) => ((a.due_on ?? "") < (b.due_on ?? "") ? -1 : 1))
    .slice(0, 4);
  const leads = useLeads().data ?? [];
  const contacts = useContacts().data ?? [];
  const follow = dueLeads(leads, m.today);
  const touch = dueContacts(contacts, m.today);
  const things = [
    follow.length ? `${follow.length} follow-up${follow.length > 1 ? "s" : ""}` : "",
    late.length ? `${late.length} late invoice${late.length > 1 ? "s" : ""}` : "",
    bills.length ? `${bills.length} bill${bills.length > 1 ? "s" : ""} coming` : "",
  ].filter(Boolean);

  return (
    <>
      <div className="head today-head">
        <div className="t">
          <div className="label">{date}</div>
          <h1 className="big">{greet(now)}, Heni</h1>
          <p className="lede desk-only">
            {things.length ? `Today: ${things.join(", ")}.` : "Nothing urgent. A good day to make something."}
          </p>
        </div>
        <div className="today-clock" aria-label={`Tunis, ${time}`}>
          <span className="num">{time}</span>
          <span className="label">Tunis</span>
        </div>
      </div>

      {/* On the phone: only what you do on the move. Money stays in Money. */}
      <div className="quick-row">
        {(
          [
            ["/nutrition?add=1", "food", "Log food", ""],
            ["/training", "training", "Gym", ""],
            ["/todo", "check", "To-do", ""],
            ["/brain?capture=1", "bulb", "Thought", ""],
            ["/tools#focus", "timer", "Focus", "desk-only"],
            ["/tools#calc", "calc", "Calculator", ""],
            ["/money?add=out", "arrowUp", "Expense", "desk-only"],
            ["/money?add=in", "arrowDown", "Income", "desk-only"],
            ["/money/plan", "target", "Forecast", "desk-only"],
          ] as const
        ).map(([to, icon, name, cls]) => (
          <Link key={to} to={to} className={"quick " + cls}>
            <Icon name={icon} size={20} />
            <span>{name}</span>
          </Link>
        ))}
        <button type="button" className="quick phone-only" onClick={() => window.dispatchEvent(new Event("hq:all"))}>
          <Icon name="grid" size={20} />
          <span>Everything</span>
        </button>
      </div>
      <div className="desk-only">
        <LinksStrip />
      </div>

      <section className="panel">
        <div className="sec-head">
          <h2 className="sec">To-do today</h2>
          <Link to="/todo" className="small">
            Calendar
          </Link>
        </div>
        <TodayTasks />
      </section>

      <section className="stats stack today-stats" style={{ ["--cols" as string]: 3 }}>
        <div className="desk-only">
          <span className="label">Safe to spend</span>
          <span className="stat xl">
            {fmt(m.safe.amount)} <span style={{ fontSize: 20 }}>TND</span>
          </span>
          <span className="small">
            {m.safe.until ? `Until ${m.safe.untilTitle} on ${shortDate(m.safe.until)}.` : "For the next 30 days."}{" "}
            Bills, savings and a cushion already set aside.
          </span>
        </div>
        <TrainingToday />
        <CheckIn />
      </section>

      <BodyToday />

      <div className="desk-only">
        <BrainToday />
      </div>

      {(follow.length > 0 || touch.length > 0) && (
        <section className="panel desk-only">
          <div className="sec-head">
            <h2 className="sec">Follow-ups</h2>
            <Link to={follow.length ? "/leads/session" : "/contacts"} className="small">
              {follow.length ? "Start outreach" : "Contacts"}
            </Link>
          </div>
          {follow.slice(0, 4).map((l) => (
            <Link key={l.id} to="/leads" className="row">
              <div className="r-main">
                <div className="r-title">{l.company || l.name}</div>
                <div className="r-sub">
                  {l.next_action || "Reach out"} · {l.source}
                </div>
              </div>
              <span
                className="tag"
                style={
                  l.next_on && l.next_on < m.today
                    ? { background: "var(--danger-soft)", color: "var(--danger)" }
                    : undefined
                }
              >
                {l.next_on && l.next_on < m.today ? "LATE" : l.stage === "new" ? "NEW" : "TODAY"}
              </span>
            </Link>
          ))}
          {touch.slice(0, 3).map((c) => (
            <Link key={c.id} to="/contacts" className="row">
              <div className="r-main">
                <div className="r-title">{c.name}</div>
                <div className="r-sub">Keep in touch · every {c.keep_in_touch_days} days</div>
              </div>
              <span className="label">CATCH UP</span>
            </Link>
          ))}
        </section>
      )}

      <section className="two desk-only">
        <div className="panel">
          <div className="sec-head">
            <h2 className="sec">Money due to you</h2>
            <Link to="/invoices" className="small">
              Invoices
            </Link>
          </div>
          {due.length === 0 && <p className="empty">No invoices waiting.</p>}
          {due.slice(0, 4).map((i) => (
            <Link key={i.id} to={`/invoices/${i.id}`} className="row">
              <div className="r-main">
                <div className="r-title">
                  {i.number} · {i.client.company || i.client.name}
                </div>
                <div className="r-sub">
                  {i.due_on
                    ? i.due_on < m.today
                      ? `Late since ${shortDate(i.due_on)}`
                      : `Due ${shortDate(i.due_on)}`
                    : "No due date"}
                </div>
              </div>
              <div className="num" style={{ fontWeight: 700 }}>
                {fmtExact(Number(i.total), i.currency)} {i.currency}
              </div>
            </Link>
          ))}
        </div>
        <div className="panel">
          <div className="sec-head">
            <h2 className="sec">Bills coming</h2>
            <Link to="/money/entries" className="small">
              Entries
            </Link>
          </div>
          {bills.length === 0 && <p className="empty">Nothing planned to pay.</p>}
          {bills.map((e) => (
            <div key={e.id} className="row">
              <div style={{ display: "flex", gap: 16 }}>
                <span className="label" style={{ width: 40, paddingTop: 3 }}>
                  {e.due_on ? weekday(e.due_on) : ""}
                </span>
                <div>
                  <div className="r-title">{e.title}</div>
                  <div className="r-sub">{shortDate(e.due_on)}</div>
                </div>
              </div>
              <div className="num" style={{ fontWeight: 700 }}>
                −{fmtExact(e.amount, e.currency)} {e.currency}
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

/** Today's mood, saved to the journal's check-in. */
function CheckIn() {
  const day = iso(new Date());
  const mood = useCheckins(3).data?.find((c) => c.day === day)?.mood ?? null;
  const save = useCheckinSave();
  const pick = (n: number) => void save(day, { mood: n });
  return (
    <div>
      <span className="label">Check-in</span>
      <span style={{ fontSize: 20, fontWeight: 700 }}>How are you today?</span>
      <div style={{ display: "flex", gap: 8 }} role="group" aria-label="Mood">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={mood === n}
            aria-label={`Mood ${n} of 5`}
            onClick={() => pick(n)}
            style={{
              width: 44,
              height: 44,
              flexShrink: 0,
              borderRadius: "50%",
              fontWeight: 700,
              border: `1px solid ${mood === n ? "var(--lilac)" : "var(--hair)"}`,
              background: mood === n ? "var(--lilac)" : "var(--surface-2)",
              color: mood === n ? "var(--on-light)" : "var(--ink)",
            }}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

function TrainingToday() {
  const workouts = useWorkouts().data ?? [];
  const sessions = useSessions(10).data ?? [];
  // The exercise library is big; its names show here only if it is already loaded (Training opens it).
  const ex = useQueryClient().getQueryData(["exercises"]) as ReturnType<typeof useExercises>["data"];
  const start = useStart();
  const open = sessions.find((s) => !s.ended_at && Date.now() - Date.parse(s.started_at) < 6 * 3600e3);
  const trainedToday = sessions.some(
    (s) => s.ended_at && new Date(s.started_at).toDateString() === new Date().toDateString(),
  );
  const next = nextWorkout(workouts, sessions.find((s) => s.workout_id)?.workout_id ?? null);
  const first = next ? ex?.byId[next.items[0]?.ex]?.name : null;
  return (
    <div>
      <span className="label">Training</span>
      <span style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em" }}>
        {open ? open.name : trainedToday ? "Done today" : next ? `${next.name} day` : "No plan yet"}
      </span>
      <span className="small">
        {open
          ? "Session in progress."
          : trainedToday
            ? "Rest well."
            : next
              ? `${next.items.length} ${next.items.length === 1 ? "exercise" : "exercises"}${first ? `, starting with ${first}` : ""}.`
              : "Build your first workout."}
      </span>
      {open ? (
        <Link to={`/training/s/${open.id}`} className="btn dark" style={{ alignSelf: "flex-start", marginTop: 8 }}>
          Back to it
        </Link>
      ) : next && !trainedToday ? (
        <button
          type="button"
          className="btn dark"
          style={{ alignSelf: "flex-start", marginTop: 8 }}
          onClick={() => start(next)}
        >
          Start session
        </button>
      ) : (
        <Link to="/training" className="btn" style={{ alignSelf: "flex-start", marginTop: 8 }}>
          Training
        </Link>
      )}
    </div>
  );
}

function BrainToday() {
  const notes = useNotes().data ?? [];
  const byId = Object.fromEntries(notes.map((n) => [n.id, n]));
  const nav = useNavigate();
  if (notes.length < 6) return null;
  return <Collision byId={byId} onOpen={() => nav("/brain")} />;
}

/** Calories, protein, water and creatine at a glance, with the two taps you do most. */
function BodyToday() {
  const day = iso(new Date());
  const profile = useProfile().data;
  const log = useFoodLog(day).data ?? [];
  const body = useDayBody(day).data;
  const act = useBodyActions();
  const t = profile ? targets(profile) : null;
  const eaten = sumLog(log);
  const burn = useBurned(day, profile?.weight_kg ?? null);
  const ml = body?.water_ml ?? 0,
    cr = body?.creatine_g ?? 0,
    crGoal = profile?.creatine_goal_g ?? 5;
  return (
    <section>
      <div className="sec-head">
        <h2 className="sec">Body today</h2>
        <Link to="/nutrition" className="small">
          Nutrition
        </Link>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 0 }}>
        <Link
          to="/nutrition"
          className="row"
          style={{ flexDirection: "column", alignItems: "flex-start", gap: 4, borderBottom: 0, paddingRight: 16 }}
        >
          <span className="label">Calories</span>
          <span style={{ fontSize: 28, fontWeight: 700 }} className="num">
            {t ? `${Math.max(0, Math.round(t.target - eaten.kcal))} left` : `${Math.round(eaten.kcal)} eaten`}
          </span>
          <span className="small">
            {t
              ? `${Math.round(eaten.kcal)} of ${t.target} · ${Math.round(eaten.protein)}/${t.protein} g protein`
              : "Set your numbers in Nutrition"}
          </span>
        </Link>
        <div
          className="row"
          style={{ flexDirection: "column", alignItems: "flex-start", gap: 4, borderBottom: 0, paddingRight: 16 }}
        >
          <span className="label">Burned training</span>
          <span style={{ fontSize: 28, fontWeight: 700 }} className="num">
            {burn.total} kcal
          </span>
          <span className="small">
            {burn.cardio.length + burn.sessions.length
              ? `${burn.sessions.length} session${burn.sessions.length === 1 ? "" : "s"}, ${burn.cardio.length} cardio`
              : "Nothing yet"}
          </span>
        </div>
        <div
          className="row"
          style={{ flexDirection: "column", alignItems: "flex-start", gap: 6, borderBottom: 0, paddingRight: 16 }}
        >
          <span className="label">Water</span>
          <span style={{ fontSize: 28, fontWeight: 700 }} className="num">
            {(ml / 1000).toFixed(2)} L
          </span>
          <button type="button" className="btn small" onClick={() => act.setDay(day, { water_ml: ml + 250 })}>
            + Glass
          </button>
        </div>
        <div className="row" style={{ flexDirection: "column", alignItems: "flex-start", gap: 6, borderBottom: 0 }}>
          <span className="label">Creatine</span>
          <span style={{ fontSize: 28, fontWeight: 700 }} className="num">
            {cr} g
          </span>
          <button
            type="button"
            className={"btn small" + (cr >= crGoal ? " dark" : "")}
            aria-pressed={cr >= crGoal}
            onClick={() => act.setDay(day, { creatine_g: cr >= crGoal ? 0 : crGoal })}
          >
            {cr >= crGoal ? "Taken ✓" : `Took ${crGoal} g`}
          </button>
        </div>
      </div>
    </section>
  );
}

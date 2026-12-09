import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Confirm, Field } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { toast } from "@/components/Toast";
import { PinInput, DEFAULT_QUESTION } from "@/auth/AuthGate";
import { deviceLabel, must, setDeviceToken, supabase } from "@/lib/supabase";
import { clearCache } from "@/lib/persist";
import { useTasks, type Task } from "@/todo/api";
import { SectionsPanel, ProblemsPanel, UsagePanel } from "./SettingsExtras";
import { disablePush, enablePush, pushState, testPush, type PushState } from "@/lib/push";

interface Device {
  id: string;
  label: string;
  created_at: string;
  last_seen: string;
  current: boolean;
}

/** Trusted devices, the code and the question, signing out, and keeping HQ on your home screen. */
export function SettingsPage() {
  const qc = useQueryClient();
  const devices = useQuery({
    queryKey: ["devices"],
    queryFn: async () => must(await supabase.rpc("my_devices")) as Device[],
  });
  const status = useQuery({
    queryKey: ["lock"],
    queryFn: async () => must(await supabase.rpc("lock_status")) as { question: string | null },
  });
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [msg, setMsg] = useState("");
  async function change(e: FormEvent) {
    e.preventDefault();
    setMsg("");
    if (pin.length !== 6 || pin !== again) return setMsg("Type the same 6-digit code twice.");
    if (answer.trim().length < 2) return setMsg("Write the answer.");
    const { data, error } = await supabase.rpc("set_lock", {
      p_pin: pin,
      p_question: question || status.data?.question || DEFAULT_QUESTION,
      p_answer: answer,
      p_label: deviceLabel(),
    });
    if (error) return setMsg(error.message);
    if (data) setDeviceToken(data as string);
    setPin("");
    setAgain("");
    setAnswer("");
    toast("Code and question changed");
  }
  const [email, setEmail] = useState("");
  useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const { data } = await supabase.auth.getUser();
      setEmail(data.user?.email ?? "");
      return data.user?.id ?? null;
    },
  });
  return (
    <>
      <div className="head">
        <div className="t">
          <div className="label">HQ</div>
          <h1 className="big">Settings</h1>
        </div>
      </div>
      <div className="m-pair">
        <section className="panel">
          <div className="pill-head">
            <h2>Trusted devices</h2>
          </div>
          <p className="small" style={{ margin: 0 }}>
            Each one passed your password, code and question once and stays signed in. Forget one you lost or no longer
            use: it's locked out at once.
          </p>
          {devices.data?.map((d) => (
            <div key={d.id} className="row">
              <div className="r-main">
                <div className="r-title" style={{ fontSize: 14 }}>
                  {d.label || "Device"}
                  {d.current && (
                    <span className="tag up" style={{ marginLeft: 8 }}>
                      This one
                    </span>
                  )}
                </div>
                <div className="r-sub">
                  Trusted{" "}
                  {new Date(d.created_at).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}{" "}
                  · last seen {new Date(d.last_seen).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                </div>
              </div>
              {!d.current && (
                <Confirm
                  className="btn small"
                  ask="Tap again to forget"
                  onConfirm={async () => {
                    must(await supabase.rpc("forget_device", { p_id: d.id }));
                    qc.invalidateQueries({ queryKey: ["devices"] });
                    toast("Device forgotten");
                  }}
                >
                  Forget
                </Confirm>
              )}
            </div>
          ))}
        </section>
        <form className="panel" onSubmit={change}>
          <div className="pill-head">
            <h2>Change code and question</h2>
          </div>
          {(status.data?.question ?? DEFAULT_QUESTION) === DEFAULT_QUESTION && (
            <p className="small" style={{ margin: 0 }}>
              Your school can be found online. Pick a question only you can answer (a nickname nobody uses, a made-up
              word), and keep the answer short.
            </p>
          )}
          <div className="field">
            <span>New 6-digit code</span>
            <PinInput value={pin} onChange={setPin} />
          </div>
          <div className="field">
            <span>Same again</span>
            <PinInput value={again} onChange={setAgain} />
          </div>
          <Field label="Question">
            <input
              className="input"
              value={question}
              placeholder={status.data?.question ?? DEFAULT_QUESTION}
              onChange={(e) => setQuestion(e.target.value)}
            />
          </Field>
          <Field label="Answer">
            <input className="input" value={answer} onChange={(e) => setAnswer(e.target.value)} autoComplete="off" />
          </Field>
          {msg && <p className="err">{msg}</p>}
          <button className="btn dark" style={{ alignSelf: "flex-start" }}>
            Save
          </button>
        </form>
      </div>
      <Notifications />
      <div className="m-pair">
        <SectionsPanel />
        <UsagePanel />
      </div>
      <ProblemsPanel />
      <div className="m-pair">
        <section className="panel">
          <div className="pill-head">
            <h2>On your phone</h2>
          </div>
          <p style={{ margin: 0 }}>
            Add HQ to your home screen: it opens full screen like an app, and iPhone keeps you signed in. In Safari, tap
            Share, then <b>Add to Home Screen</b>. On a Mac in Chrome: the install icon in the address bar.
          </p>
        </section>
        <section className="panel">
          <div className="pill-head">
            <h2>Account</h2>
          </div>
          <p className="small" style={{ margin: 0 }}>
            Signed in as {email}. HQ stays signed in on this device until you sign out here.
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                clearCache();
                qc.clear();
                location.reload();
              }}
            >
              <Icon name="reset" size={15} />
              Reload everything
            </button>
            <Confirm
              className="btn"
              ask="Tap again to sign out"
              onConfirm={async () => {
                clearCache();
                await supabase.auth.signOut();
              }}
            >
              <Icon name="logout" size={15} />
              Sign out
            </Confirm>
          </div>
        </section>
      </div>
    </>
  );
}

/** When the next to-do reminder will ring (the server sends it; this only shows it). */
function nextReminder(tasks: Task[]) {
  const now = Date.now();
  let best: { title: string; at: Date } | null = null;
  for (const t of tasks) {
    if (t.done || t.remind == null || !t.day) continue;
    const at = new Date(`${t.day}T${(t.at ?? "09:00").slice(0, 5)}:00`);
    at.setMinutes(at.getMinutes() - t.remind);
    if (at.getTime() > now && (!best || at < best.at)) best = { title: t.title, at };
  }
  return best;
}

/** Reminders from the to-do list, and a morning money note, as phone notifications with sound. */
function Notifications() {
  const qc = useQueryClient();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const settings = useQuery({
    queryKey: ["notify-prefs"],
    queryFn: async () =>
      (
        must(await supabase.from("settings").select("notify").single()) as {
          notify: { tasks?: boolean; money?: boolean; hour?: number; quiet?: { from: number; to: number } | null };
        }
      ).notify ?? {},
  });
  useEffect(() => {
    void pushState().then(setState);
  }, []);
  const prefs = {
    tasks: true,
    money: true,
    hour: 9,
    quiet: null as { from: number; to: number } | null,
    ...(settings.data ?? {}),
  };
  const next = nextReminder(useTasks().data ?? []);
  async function setPref(p: Partial<typeof prefs>) {
    must(
      await supabase
        .from("settings")
        .update({ notify: { ...prefs, ...p } })
        .eq("id", true),
    );
    qc.invalidateQueries({ queryKey: ["notify-prefs"] });
    toast("Saved");
  }
  return (
    <section className="panel">
      <div className="pill-head">
        <h2>Notifications</h2>
        {state === "on" && <span className="tag up">On for this device</span>}
      </div>
      {state === "needs-home-screen" && (
        <p style={{ margin: 0 }}>
          On iPhone, notifications only work in the Home Screen app. Add HQ to your Home Screen (Share → Add to Home
          Screen), open it from there, and come back here.
        </p>
      )}
      {state === "unsupported" && (
        <p style={{ margin: 0 }}>
          This browser can't receive notifications. On iPhone you need iOS 16.4 or later, in the Home Screen app.
        </p>
      )}
      {state === "denied" && (
        <p style={{ margin: 0 }}>
          Notifications are blocked for HQ. Turn them on in the phone's Settings → Notifications → HQ, then come back.
        </p>
      )}
      {(state === "off" || state === "on") && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {state === "off" ? (
            <button
              type="button"
              className="btn dark"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  setState(await enablePush());
                  toast("Notifications on");
                } catch (e) {
                  toast((e as Error).message, "err");
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Icon name="bolt" size={16} />
              Turn on notifications
            </button>
          ) : (
            <button
              type="button"
              className="btn"
              onClick={async () => {
                await disablePush();
                setState("off");
                toast("Notifications off on this device");
              }}
            >
              Turn off here
            </button>
          )}
          {state === "on" && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const n = await testPush();
                  toast(
                    n ? "Test sent. It should arrive in a few seconds." : "No device is set up yet.",
                    n ? "ok" : "err",
                  );
                } catch (e) {
                  toast((e as Error).message, "err");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Send a test
            </button>
          )}
        </div>
      )}
      <label className="check">
        <input type="checkbox" checked={prefs.tasks !== false} onChange={(e) => setPref({ tasks: e.target.checked })} />{" "}
        To-do and meeting reminders, at the time you choose on each one
      </label>
      <label className="check">
        <input type="checkbox" checked={prefs.money !== false} onChange={(e) => setPref({ money: e.target.checked })} />{" "}
        A morning note: what to pay and receive today and tomorrow, late payments, today's list
      </label>
      <label className="field" style={{ maxWidth: 220 }}>
        <span>Morning note at</span>
        <select className="input" value={prefs.hour} onChange={(e) => setPref({ hour: Number(e.target.value) })}>
          {[6, 7, 8, 9, 10, 11, 12].map((h) => (
            <option key={h} value={h}>
              {h}:00
            </option>
          ))}
        </select>
      </label>
      <label className="field" style={{ maxWidth: 360 }}>
        <span>Quiet hours: reminders wait until they end</span>
        <select
          className="input"
          value={prefs.quiet ? `${prefs.quiet.from}-${prefs.quiet.to}` : ""}
          onChange={(e) => {
            const [f, t] = e.target.value.split("-").map(Number);
            void setPref({ quiet: e.target.value ? { from: f, to: t } : null });
          }}
        >
          <option value="">None</option>
          <option value="22-7">22:00 to 7:00</option>
          <option value="23-7">23:00 to 7:00</option>
          <option value="23-8">23:00 to 8:00</option>
          <option value="0-8">Midnight to 8:00</option>
        </select>
      </label>
      {next && (
        <p style={{ margin: 0 }}>
          Next reminder: <b>{next.title}</b>,{" "}
          {next.at.toLocaleString("en-GB", {
            weekday: "short",
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </p>
      )}
      <p className="small" style={{ margin: 0 }}>
        They play your phone's notification sound (iPhone doesn't let web apps pick their own), and respect silent mode
        and Focus.
      </p>
    </section>
  );
}

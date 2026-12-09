import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { configured, deviceLabel, deviceToken, setDeviceToken, supabase } from "@/lib/supabase";

type Stage = "loading" | "signed-out" | "taken" | "offline" | "set-lock" | "unlock" | "in";
interface Status {
  owner: boolean;
  set: boolean;
  question: string | null;
  trusted: boolean;
  locked_until: string | null;
}

export const DEFAULT_QUESTION = "Where did I study my 2ème année primaire?";
const CACHE = "hq.trusted";

/**
 * Three locks, once per device: your password, a 6-digit code and your personal question. After that the
 * device is trusted and stays signed in (the session refreshes itself), until you sign out or forget the
 * device in Settings. The database refuses every row to an untrusted device.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const [uid, setUid] = useState<string | null | undefined>(undefined);
  const [stage, setStage] = useState<Stage>("loading");
  const [status, setStatus] = useState<Status | null>(null);
  const checked = useRef<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setUid(data.session?.user.id ?? null));
    // Token refreshes fire this too; only a different person (or none) re-runs the checks below.
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setUid(s?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  async function check(id: string) {
    // Open straight away on a device that was trusted last time; the check below still runs.
    let cached = false;
    try {
      cached = localStorage.getItem(CACHE) === id && !!deviceToken();
    } catch {
      /* storage off */
    }
    if (cached) setStage("in");
    try {
      const claim = await supabase.rpc("claim_office");
      if (claim.error) {
        if (claim.error.message.includes("office_taken")) return setStage("taken");
        throw claim.error;
      }
      const { data, error } = await supabase.rpc("lock_status");
      // Before the database has the new lock (an older database), the password alone opens HQ, as before.
      if (error && (error.code === "PGRST202" || /lock_status/.test(error.message))) {
        setStage("in");
        return;
      }
      if (error) throw error;
      const s = data as Status;
      setStatus(s);
      if (!s.set) {
        setStage("set-lock");
        return;
      }
      if (s.trusted) {
        try {
          localStorage.setItem(CACHE, id);
        } catch {
          /* storage off */
        }
        void supabase.rpc("device_seen");
        setStage("in");
      } else {
        if (deviceToken()) setDeviceToken(null); // forgotten from Settings
        try {
          localStorage.removeItem(CACHE);
        } catch {
          /* storage off */
        }
        setStage("unlock");
      }
    } catch {
      // No network: a trusted device keeps working from what it has; anything else waits.
      if (!cached) setStage("offline");
    }
  }

  useEffect(() => {
    if (uid === undefined) return;
    if (uid === null) {
      checked.current = null;
      setStage("signed-out");
      return;
    }
    if (checked.current === uid) return;
    checked.current = uid;
    void check(uid);
  }, [uid]);

  if (!configured)
    return (
      <Box title="Not connected yet">
        <p>Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to connect HQ to its database.</p>
      </Box>
    );
  if (stage === "loading") return <Splash />;
  if (stage === "signed-out") return <SignIn />;
  if (stage === "taken")
    return (
      <Box title="Not your HQ">
        <p>This HQ already belongs to someone else.</p>
        <button className="btn" onClick={() => supabase.auth.signOut()}>
          Sign out
        </button>
      </Box>
    );
  if (stage === "offline")
    return (
      <Box title="No connection">
        <p>HQ can't reach its database. Check the connection and try again.</p>
        <button className="btn dark" onClick={() => uid && check(uid)}>
          Try again
        </button>
      </Box>
    );
  if (stage === "set-lock")
    return (
      <SetLock
        onDone={() => {
          try {
            localStorage.setItem(CACHE, uid!);
          } catch {
            /* */
          }
          setStage("in");
        }}
      />
    );
  if (stage === "unlock")
    return (
      <Unlock
        status={status}
        onDone={() => {
          try {
            localStorage.setItem(CACHE, uid!);
          } catch {
            /* */
          }
          setStage("in");
        }}
      />
    );
  return <>{children}</>;
}

function Splash() {
  return (
    <div className="auth">
      <div className="splash" aria-label="Opening HQ">
        <span className="mark big" aria-hidden="true">
          HB
        </span>
      </div>
    </div>
  );
}

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="auth">
      <div className="box">
        <span className="mark" aria-hidden="true">
          HB
        </span>
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  );
}

function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const res = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (res.error)
      setMsg(res.error.message === "Invalid login credentials" ? "Wrong email or password." : res.error.message);
  }
  return (
    <div className="auth">
      <form onSubmit={submit} className="box">
        <span className="mark" aria-hidden="true">
          HB
        </span>
        <h1>Heni's HQ</h1>
        <p style={{ margin: 0 }}>Sign in. You'll stay signed in on this device.</p>
        <label className="field">
          <span>Email</span>
          <input
            className="input"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label className="field">
          <span>Password</span>
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {msg && (
          <p className="err" role="alert">
            {msg}
          </p>
        )}
        <button className="btn dark" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}

/** Six boxes for the code; typing, pasting and deleting all behave. */
export function PinInput({
  value,
  onChange,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <div className="pin" onClick={(e) => (e.currentTarget.querySelector("input") as HTMLInputElement)?.focus()}>
      <input
        className="pin-input"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={6}
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        aria-label="6-digit code"
      />
      {Array.from({ length: 6 }, (_, i) => (
        <span key={i} className={"pin-box" + (i === value.length ? " at" : "") + (value[i] ? " full" : "")}>
          {value[i] ? "•" : ""}
        </span>
      ))}
    </div>
  );
}

function SetLock({ onDone }: { onDone: () => void }) {
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [question, setQuestion] = useState(DEFAULT_QUESTION);
  const [answer, setAnswer] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setMsg("");
    if (pin.length !== 6) return setMsg("The code is 6 digits.");
    if (/^(\d)\1{5}$/.test(pin) || pin === "123456" || pin === "654321")
      return setMsg("Too easy to guess. Pick another code.");
    if (pin !== again) return setMsg("The two codes don't match.");
    if (answer.trim().length < 2) return setMsg("Write your answer.");
    setBusy(true);
    const { data, error } = await supabase.rpc("set_lock", {
      p_pin: pin,
      p_question: question,
      p_answer: answer,
      p_label: deviceLabel(),
    });
    setBusy(false);
    if (error || !data) return setMsg(error?.message ?? "Couldn't save. Try again.");
    setDeviceToken(data as string);
    onDone();
  }
  return (
    <div className="auth">
      <form onSubmit={submit} className="box">
        <span className="mark" aria-hidden="true">
          HB
        </span>
        <h1>Two more locks</h1>
        <p style={{ margin: 0 }}>
          On a new device, HQ will ask for your password, this code and your answer, once. After that the device stays
          signed in.
        </p>
        <div className="field">
          <span>Choose a 6-digit code</span>
          <PinInput value={pin} onChange={setPin} autoFocus />
        </div>
        <div className="field">
          <span>Same code again</span>
          <PinInput value={again} onChange={setAgain} />
        </div>
        <label className="field">
          <span>Personal question</span>
          <input className="input" value={question} onChange={(e) => setQuestion(e.target.value)} />
        </label>
        <label className="field">
          <span>Your answer</span>
          <input className="input" value={answer} onChange={(e) => setAnswer(e.target.value)} autoComplete="off" />
        </label>
        <p className="small" style={{ margin: 0 }}>
          Capitals, accents and spaces don't matter in the answer.
        </p>
        {msg && (
          <p className="err" role="alert">
            {msg}
          </p>
        )}
        <button className="btn dark" disabled={busy}>
          {busy ? "Saving…" : "Lock it"}
        </button>
      </form>
    </div>
  );
}

function Unlock({ status, onDone }: { status: Status | null; onDone: () => void }) {
  const [pin, setPin] = useState("");
  const [answer, setAnswer] = useState("");
  const [msg, setMsg] = useState(status?.locked_until ? lockedMsg(status.locked_until) : "");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setMsg("");
    setBusy(true);
    const { data, error } = await supabase.rpc("unlock_device", {
      p_pin: pin,
      p_answer: answer,
      p_label: deviceLabel(),
    });
    setBusy(false);
    if (error) {
      const m = error.message.match(/locked_until (.+)$/);
      return setMsg(m ? lockedMsg(m[1]) : error.message);
    }
    if (!data) {
      setPin("");
      return setMsg("The code or the answer is wrong. After 5 wrong tries HQ waits 15 minutes.");
    }
    setDeviceToken(data as string);
    onDone();
  }
  return (
    <div className="auth">
      <form onSubmit={submit} className="box">
        <span className="mark" aria-hidden="true">
          HB
        </span>
        <h1>New device</h1>
        <p style={{ margin: 0 }}>Enter your code and answer once to trust this device.</p>
        <div className="field">
          <span>6-digit code</span>
          <PinInput value={pin} onChange={setPin} autoFocus />
        </div>
        <label className="field">
          <span>{status?.question ?? DEFAULT_QUESTION}</span>
          <input className="input" value={answer} onChange={(e) => setAnswer(e.target.value)} autoComplete="off" />
        </label>
        {msg && (
          <p className="err" role="alert">
            {msg}
          </p>
        )}
        <button className="btn dark" disabled={busy || pin.length !== 6 || !answer.trim()}>
          {busy ? "Checking…" : "Open HQ"}
        </button>
        <button type="button" className="btn" onClick={() => supabase.auth.signOut()}>
          Sign out
        </button>
      </form>
    </div>
  );
}
const lockedMsg = (iso: string) =>
  `Too many wrong tries. Try again after ${new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.`;

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { configured, supabase } from "@/lib/supabase";

type Stage = "loading" | "signed-out" | "claim" | "taken" | "enrol" | "verify" | "in";

/**
 * Everything behind sign-in. Order: sign in → claim the office (first time only) → set up 2-step (first
 * time only) → enter the 6-digit code each session. The database refuses every row until all of that is done.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [stage, setStage] = useState<Stage>("loading");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setStage("signed-out"); return; }
    let live = true;
    (async () => {
      try {
      const { error } = await supabase.rpc("claim_office");
      if (!live) return;
      if (error) { setStage(error.message.includes("office_taken") ? "taken" : "claim"); return; }
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (!live) return;
      if (aal?.currentLevel === "aal2") setStage("in");
      else if (aal?.nextLevel === "aal2") setStage("verify");
      else setStage(laterSet() ? "in" : "enrol");
      } catch { if (live) setStage("claim"); }
    })();
    return () => { live = false; };
  }, [session]);

  if (!configured) return <Box title="Not connected yet"><p>Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to connect HQ to its database.</p></Box>;
  if (stage === "loading") return <Box title="HQ"><p className="label">Opening…</p></Box>;
  if (stage === "signed-out") return <SignIn />;
  if (stage === "taken") return <Box title="Not your office"><p>This HQ already belongs to someone else.</p><button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button></Box>;
  if (stage === "claim") return <Box title="Something went wrong"><p>HQ couldn't be opened. Try again in a moment.</p><button className="btn" onClick={() => location.reload()}>Try again</button></Box>;
  if (stage === "enrol") return <Enrol onDone={() => setStage("in")} />;
  if (stage === "verify") return <Verify onDone={() => setStage("in")} />;
  return <>{children}</>;
}

// "Later" for 2-step: remembered on this browser only, until it's turned on.
const LATER = "hq.mfa.later";
function laterSet(): boolean { try { return localStorage.getItem(LATER) === "1"; } catch { return false; } }
export function setLater(on: boolean) { try { on ? localStorage.setItem(LATER, "1") : localStorage.removeItem(LATER); } catch { /* storage off */ } }

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="auth"><div className="box">
      <div className="label">Heni Barhoumi · HQ</div>
      <h1>{title}</h1>
      {children}
    </div></div>
  );
}

function SignIn() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg("");
    const res = mode === "in"
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } });
    setBusy(false);
    if (res.error) setMsg(res.error.message);
    else if (mode === "up" && !res.data.session) setMsg("Check your email to confirm, then sign in.");
  }
  return (
    <div className="auth">
      <form onSubmit={submit}>
        <div className="label">Heni Barhoumi · HQ</div>
        <h1>{mode === "in" ? "Sign in" : "Open your HQ"}</h1>
        <label className="field"><span>Email</span><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label className="field"><span>Password</span><input className="input" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {msg && <p className="err" role="alert">{msg}</p>}
        <button className="btn dark" disabled={busy}>{mode === "in" ? "Sign in" : "Create the account"}</button>
        <button type="button" className="btn" onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {mode === "in" ? "First time: open your HQ" : "I already have an account"}
        </button>
      </form>
    </div>
  );
}

function Enrol({ onDone }: { onDone: () => void }) {
  const [qr, setQr] = useState("");
  const [secret, setSecret] = useState("");
  const [factorId, setFactorId] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    (async () => {
      const { data: list } = await supabase.auth.mfa.listFactors();
      for (const f of list?.all ?? []) if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "HQ phone" });
      if (error) { setMsg(error.message); return; }
      setFactorId(data.id); setQr(data.totp.qr_code); setSecret(data.totp.secret);
    })();
  }, []);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
    if (error) setMsg("That code didn't match. Try the newest one."); else onDone();
  }
  return (
    <div className="auth">
      <form onSubmit={submit}>
        <div className="label">One-time setup</div>
        <h1>Lock it with your phone</h1>
        <p>Scan this with an authenticator app (1Password, Google Authenticator, Authy). HQ will ask for a 6-digit code each time you sign in.</p>
        {qr && <img src={qr} alt="Code to scan with your authenticator app" width={180} height={180} />}
        {secret && <p className="small">Can't scan? Enter this key: <span className="num" style={{ fontFamily: "var(--mono)" }}>{secret}</span></p>}
        <label className="field"><span>6-digit code</span><input className="input num" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required /></label>
        {msg && <p className="err" role="alert">{msg}</p>}
        <button className="btn dark" disabled={!factorId || code.length !== 6}>Turn on</button>
        <button type="button" className="btn" onClick={async () => {
          if (factorId) await supabase.auth.mfa.unenroll({ factorId });
          setLater(true); onDone();
        }}>Skip for now</button>
        <p className="small">Until it's on, your password alone opens HQ. You can turn it on any time from the menu.</p>
      </form>
    </div>
  );
}

function Verify({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    const { data } = await supabase.auth.mfa.listFactors();
    const f = data?.totp.find((x) => x.status === "verified");
    if (!f) { setMsg("No authenticator found."); return; }
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: f.id, code });
    if (error) setMsg("That code didn't match."); else onDone();
  }
  return (
    <div className="auth">
      <form onSubmit={submit}>
        <div className="label">Heni Barhoumi · HQ</div>
        <h1>Your code</h1>
        <label className="field"><span>6-digit code from your phone</span><input className="input num" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required /></label>
        {msg && <p className="err" role="alert">{msg}</p>}
        <button className="btn dark" disabled={code.length !== 6}>Open HQ</button>
        <button type="button" className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </form>
    </div>
  );
}

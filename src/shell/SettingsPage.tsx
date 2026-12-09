import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Confirm, Field } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { toast } from "@/components/Toast";
import { PinInput, DEFAULT_QUESTION } from "@/auth/AuthGate";
import { deviceLabel, must, setDeviceToken, supabase } from "@/lib/supabase";
import { clearCache } from "@/lib/persist";

interface Device { id: string; label: string; created_at: string; last_seen: string; current: boolean }

/** Trusted devices, the code and the question, signing out, and keeping HQ on your home screen. */
export function SettingsPage() {
  const qc = useQueryClient();
  const devices = useQuery({ queryKey: ["devices"], queryFn: async () => must(await supabase.rpc("my_devices")) as Device[] });
  const status = useQuery({ queryKey: ["lock"], queryFn: async () => must(await supabase.rpc("lock_status")) as { question: string | null } });
  const [pin, setPin] = useState(""); const [again, setAgain] = useState("");
  const [question, setQuestion] = useState(""); const [answer, setAnswer] = useState("");
  const [msg, setMsg] = useState("");
  async function change(e: FormEvent) {
    e.preventDefault(); setMsg("");
    if (pin.length !== 6 || pin !== again) return setMsg("Type the same 6-digit code twice.");
    if (answer.trim().length < 2) return setMsg("Write the answer.");
    const { data, error } = await supabase.rpc("set_lock", { p_pin: pin, p_question: question || status.data?.question || DEFAULT_QUESTION, p_answer: answer, p_label: deviceLabel() });
    if (error) return setMsg(error.message);
    if (data) setDeviceToken(data as string);
    setPin(""); setAgain(""); setAnswer(""); toast("Code and question changed");
  }
  const [email, setEmail] = useState("");
  useQuery({ queryKey: ["me"], queryFn: async () => { const { data } = await supabase.auth.getUser(); setEmail(data.user?.email ?? ""); return data.user?.id ?? null; } });
  return (
    <>
      <div className="head"><div className="t"><div className="label">HQ</div><h1 className="big">Settings</h1></div></div>
      <div className="m-pair">
        <section className="panel">
          <div className="pill-head"><h2>Trusted devices</h2></div>
          <p className="small" style={{ margin: 0 }}>Each one passed your password, code and question once and stays signed in. Forget one you lost or no longer use: it's locked out at once.</p>
          {devices.data?.map((d) => (
            <div key={d.id} className="row">
              <div className="r-main"><div className="r-title" style={{ fontSize: 14 }}>{d.label || "Device"}{d.current && <span className="tag up" style={{ marginLeft: 8 }}>This one</span>}</div><div className="r-sub">Trusted {new Date(d.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · last seen {new Date(d.last_seen).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</div></div>
              {!d.current && <Confirm className="btn small" ask="Tap again to forget" onConfirm={async () => { must(await supabase.rpc("forget_device", { p_id: d.id })); qc.invalidateQueries({ queryKey: ["devices"] }); toast("Device forgotten"); }}>Forget</Confirm>}
            </div>
          ))}
        </section>
        <form className="panel" onSubmit={change}>
          <div className="pill-head"><h2>Change code and question</h2></div>
          <div className="field"><span>New 6-digit code</span><PinInput value={pin} onChange={setPin} /></div>
          <div className="field"><span>Same again</span><PinInput value={again} onChange={setAgain} /></div>
          <Field label="Question"><input className="input" value={question} placeholder={status.data?.question ?? DEFAULT_QUESTION} onChange={(e) => setQuestion(e.target.value)} /></Field>
          <Field label="Answer"><input className="input" value={answer} onChange={(e) => setAnswer(e.target.value)} autoComplete="off" /></Field>
          {msg && <p className="err">{msg}</p>}
          <button className="btn dark" style={{ alignSelf: "flex-start" }}>Save</button>
        </form>
      </div>
      <div className="m-pair">
        <section className="panel">
          <div className="pill-head"><h2>On your phone</h2></div>
          <p style={{ margin: 0 }}>Add HQ to your home screen: it opens full screen like an app, and iPhone keeps you signed in. In Safari, tap Share, then <b>Add to Home Screen</b>. On a Mac in Chrome: the install icon in the address bar.</p>
        </section>
        <section className="panel">
          <div className="pill-head"><h2>Account</h2></div>
          <p className="small" style={{ margin: 0 }}>Signed in as {email}. HQ stays signed in on this device until you sign out here.</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn" onClick={() => { clearCache(); qc.clear(); location.reload(); }}><Icon name="reset" size={15} />Reload everything</button>
            <Confirm className="btn" ask="Tap again to sign out" onConfirm={async () => { clearCache(); await supabase.auth.signOut(); }}><Icon name="logout" size={15} />Sign out</Confirm>
          </div>
        </section>
      </div>
    </>
  );
}

// Phone notifications. Every minute a database job calls this: due reminders from the to-do list go out
// right away, and once a morning a short money note (what to pay and receive today and tomorrow).
// The signed-in owner can also ask for a test notification from Settings.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-hq-device" };
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
// Keys live in a private table only the server can read (no app access), so nothing has to be typed into a dashboard.
let keys: { vapid_public: string; vapid_private: string; cron_key: string } | null = null;
async function getKeys() {
  if (!keys) {
    let { data } = await admin.from("notify_keys").select("vapid_public, vapid_private, cron_key").eq("id", 1).maybeSingle();
    if (!data) {
      // First run: make the keys here, so the private one never leaves the server.
      const v = webpush.generateVAPIDKeys();
      const cron = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
      await admin.from("notify_keys").upsert({ id: 1, vapid_public: v.publicKey, vapid_private: v.privateKey, cron_key: cron }, { onConflict: "id", ignoreDuplicates: true });
      ({ data } = await admin.from("notify_keys").select("vapid_public, vapid_private, cron_key").eq("id", 1).single());
    }
    keys = data;
  }
  return keys!;
}
const VAPID = { subject: "mailto:contact@henibarhoumi.com", publicKey: "", privateKey: "" };

interface Sub { id: string; endpoint: string; p256dh: string; auth: string }
interface Msg { title: string; body: string; url?: string; tag?: string }

async function send(subs: Sub[], m: Msg) {
  let sent = 0;
  for (const s of subs) {
    try {
      const d = webpush.generateRequestDetails({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(m), { vapidDetails: VAPID, TTL: 3600, urgency: "high" });
      const r = await fetch(d.endpoint, { method: "POST", headers: d.headers as Record<string, string>, body: d.body });
      if (r.status === 404 || r.status === 410) await admin.from("push_subscriptions").delete().eq("id", s.id); // phone unsubscribed
      else if (r.ok) sent++;
    } catch (e) { console.error("push failed", (e as Error).message); }
  }
  return sent;
}

const money = (n: number, c: string) => `${Number(n).toLocaleString("en-US", { maximumFractionDigits: c === "TND" ? 0 : 2 })} ${c}`;
const hhmm = (t: string | null) => (t ? t.slice(0, 5) : "");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const body = await req.json().catch(() => ({}));
  const k = await getKeys(); VAPID.publicKey = k.vapid_public; VAPID.privateKey = k.vapid_private;

  // The public key, for the phone to subscribe with. It is public by design.
  if (body.key) return Response.json({ key: k.vapid_public }, { headers: cors });

  // A test from Settings: only the owner's own subscriptions can be read with their sign-in.
  if (body.test) {
    const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "", "x-hq-device": req.headers.get("x-hq-device") ?? "" } } });
    const { data } = await user.from("push_subscriptions").select("id, endpoint, p256dh, auth");
    const n = await send((data ?? []) as Sub[], { title: "HQ", body: "Notifications work. Reminders and money notes will arrive like this.", url: "/", tag: "test" });
    return Response.json({ sent: n }, { headers: cors });
  }

  if (!k.cron_key || req.headers.get("x-cron-key") !== k.cron_key) return new Response("no", { status: 401, headers: cors });
  const { data: subs } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth");
  if (!subs?.length) return Response.json({ subs: 0 });
  // Security alerts first, whatever the settings: a new device, or HQ locking itself.
  let sent = 0;
  const { data: alerts } = await admin.rpc("take_alerts");
  for (const a of (alerts ?? []) as { title: string; body: string }[])
    sent += await send(subs as Sub[], { title: a.title, body: a.body, url: "/settings", tag: "alert-" + a.title });
  const { data: settings } = await admin.from("settings").select("notify").limit(1).maybeSingle();
  const prefs = (settings?.notify ?? {}) as { tasks?: boolean; money?: boolean };

  if (prefs.tasks !== false) {
    const { data: due } = await admin.rpc("take_due_reminders");
    for (const t of (due ?? []) as { id: string; title: string; kind: string; at: string | null; note: string }[]) {
      sent += await send(subs as Sub[], { title: t.kind === "event" ? `${hhmm(t.at) ? hhmm(t.at) + " · " : ""}${t.title}` : t.title, body: t.note?.slice(0, 120) || (t.kind === "event" ? "Coming up" : t.at ? `Due at ${hhmm(t.at)}` : "Due today"), url: "/todo", tag: "task-" + t.id });
    }
  }
  const { data: digest } = await admin.rpc("take_money_digest");
  if (digest) {
    const d = digest as { pay: { title: string; amount: number; currency: string }[]; get: { title: string; amount: number; currency: string }[]; late: number; today_tasks: number };
    const parts = [
      ...d.pay.slice(0, 3).map((x) => `Pay ${money(x.amount, x.currency)} · ${x.title}`),
      ...d.get.slice(0, 2).map((x) => `Receive ${money(x.amount, x.currency)} · ${x.title}`),
      d.late ? `${d.late} payment${d.late > 1 ? "s" : ""} owed to you ${d.late > 1 ? "are" : "is"} late` : "",
      d.today_tasks ? `${d.today_tasks} thing${d.today_tasks > 1 ? "s" : ""} on today's list` : "",
    ].filter(Boolean);
    if (parts.length) sent += await send(subs as Sub[], { title: "Good morning, Heni", body: parts.join("\n"), url: d.pay.length || d.get.length || d.late ? "/money/plan" : "/todo", tag: "morning" });
  }
  return Response.json({ sent });
});

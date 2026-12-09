// Phone notifications. Every minute a database job calls this: due reminders from the to-do list go out
// right away, and once a morning a short money note (what to pay and receive today and tomorrow).
// The signed-in owner can also ask for a test notification from Settings.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-hq-device" };
const VAPID = { subject: "mailto:contact@henibarhoumi.com", publicKey: Deno.env.get("VAPID_PUBLIC")!, privateKey: Deno.env.get("VAPID_PRIVATE")! };
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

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

  // A test from Settings: only the owner's own subscriptions can be read with their sign-in.
  if (body.test) {
    const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "", "x-hq-device": req.headers.get("x-hq-device") ?? "" } } });
    const { data } = await user.from("push_subscriptions").select("id, endpoint, p256dh, auth");
    const n = await send((data ?? []) as Sub[], { title: "HQ", body: "Notifications work. Reminders and money notes will arrive like this.", url: "/", tag: "test" });
    return Response.json({ sent: n }, { headers: cors });
  }

  if (req.headers.get("x-cron-key") !== Deno.env.get("CRON_KEY")) return new Response("no", { status: 401, headers: cors });
  const { data: subs } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth");
  if (!subs?.length) return Response.json({ subs: 0 });
  const { data: settings } = await admin.from("settings").select("notify").limit(1).maybeSingle();
  const prefs = (settings?.notify ?? {}) as { tasks?: boolean; money?: boolean };
  let sent = 0;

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

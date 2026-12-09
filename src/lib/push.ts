// Notifications on this device. On iPhone they work in the Home Screen app (iOS 16.4 or later), after you
// allow them with a tap. The phone plays its usual notification sound.
import { deviceLabel, must, supabase } from "./supabase";

async function publicKey(): Promise<string> {
  const { data, error } = await supabase.functions.invoke("notify", { body: { key: true } });
  if (error || !data?.key) throw new Error("Couldn't reach the notification service. Try again online.");
  return data.key as string;
}

export function registerWorker() {
  if (!("serviceWorker" in navigator) || import.meta.env.DEV) return;
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

export type PushState = "unsupported" | "needs-home-screen" | "denied" | "off" | "on";

const standalone = () =>
  matchMedia("(display-mode: standalone)").matches ||
  (navigator as unknown as { standalone?: boolean }).standalone === true;
const iOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

export async function pushState(): Promise<PushState> {
  if (iOS() && !standalone()) return "needs-home-screen";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
    return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

const key = (b64: string) => {
  const p = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + p).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** Must run from a tap: iPhone only asks for permission then. */
export async function enablePush(): Promise<PushState> {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return perm === "denied" ? "denied" : "off";
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(await publicKey()) }));
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  must(
    await supabase
      .from("push_subscriptions")
      .upsert(
        { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, label: deviceLabel() },
        { onConflict: "endpoint" },
      ),
  );
  return "on";
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe();
  }
}

export async function testPush(): Promise<number> {
  const { data, error } = await supabase.functions.invoke("notify", { body: { test: true } });
  if (error) throw error;
  return (data as { sent: number }).sent;
}

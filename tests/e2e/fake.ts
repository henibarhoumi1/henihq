// A fake Supabase for the browser tests: every request to demo.supabase.co gets sample data back.
import type { Page, Route } from "@playwright/test";
import fx from "./fixtures.json" with { type: "json" };

type Rows = Record<string, unknown>;
const data = fx.data as unknown as Record<string, Rows[] | Rows>;
export const session = fx.session;

export async function fakeSupabase(page: Page, opts: { lockSet?: boolean; trusted?: boolean } = {}) {
  await page.addInitScript((s) => localStorage.setItem("sb-demo-auth-token", JSON.stringify(s)), session);
  await page.route("https://demo.supabase.co/**", (route) => handle(route, opts));
}

function handle(route: Route, opts: { lockSet?: boolean; trusted?: boolean }) {
  const url = route.request().url();
  const ok = (body: unknown) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  const none = () => route.fulfill({ status: 204, body: "" });
  if (url.includes("/rpc/claim_office") || url.includes("/rpc/device_seen") || url.includes("/rpc/note_usage"))
    return none();
  if (url.includes("/rpc/lock_status"))
    return ok({
      owner: true,
      set: opts.lockSet ?? true,
      question: "Where did I study my 2ème année primaire?",
      trusted: opts.trusted ?? true,
      locked_until: null,
    });
  if (url.includes("/rpc/my_devices"))
    return ok([
      {
        id: "d1",
        label: "Mac · Chrome",
        created_at: "2026-12-09T10:00:00Z",
        last_seen: "2026-12-09T15:00:00Z",
        current: true,
      },
      {
        id: "d2",
        label: "iPhone · Safari",
        created_at: "2026-12-09T11:00:00Z",
        last_seen: "2026-12-09T12:00:00Z",
        current: false,
      },
    ]);
  if (url.includes("/rpc/account_balances")) return ok(data.balances);
  if (url.includes("/rpc/link_suggestions"))
    return ok([
      {
        id: "n2",
        title: "Everyday people, not athletes",
        kind: "thought",
        created_at: "2026-10-03",
        score: 0.6,
        reason: "close in meaning · 7 months apart",
      },
    ]);
  if (url.includes("/rpc/collision")) return ok([{ a: "n1", b: "n2", sim: 0.88 }]);
  if (url.includes("/rpc/get_public_invoice")) return ok({ ...fx.inv, seller: data.invoice_settings });
  if (url.includes("/rpc/")) return ok(null);
  if (url.includes("/functions/v1/"))
    return ok({
      done: 0,
      key: "BErVAkfMTtiXGBIG5E0A1FmnhcudpenCKLdl6lt1Yq9aGyM-RudjnXj6d831mU95iZ603zlLI4RvHAzC0FvkoZc",
    });
  if (url.includes("/auth/v1/")) return ok(url.includes("user") || url.includes("factors") ? session.user : {});
  if (url.includes("/storage/v1/")) return ok([]);
  const m = url.match(/\/rest\/v1\/([a-z_]+)/);
  if (m && m[1] in data) {
    const t = m[1];
    let body: unknown = data[t];
    if (url.includes("id=eq.i1")) body = fx.inv;
    else if (["pages", "productions", "whiteboards"].includes(t) && url.includes("id=eq.")) {
      const hit = (data[t] as Rows[]).filter((x) => url.includes("id=eq." + x.id));
      if (hit.length) body = hit;
    } else if (t === "sessions" && url.includes("id=eq.")) {
      const w = (data.workouts as Rows[])[0];
      body = [
        {
          id: url.split("id=eq.")[1].split("&")[0],
          workout_id: "w1",
          name: "Push",
          plan: w.items,
          started_at: "2026-12-09T08:00:00Z",
          ended_at: null,
          note: "",
        },
      ];
    } else if (t === "session_sets" && url.includes("session_id=eq.")) body = [];
    const single = (route.request().headers()["accept"] ?? "").startsWith("application/vnd.pgrst.object");
    if (single && Array.isArray(body)) body = body[0] ?? null;
    if (route.request().method() !== "GET") return ok(Array.isArray(body) ? [] : body);
    return ok(body);
  }
  return ok([]);
}

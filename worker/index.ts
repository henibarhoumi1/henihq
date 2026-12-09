// HQ's worker: serves the built app (every unknown path falls back to index.html so the app's routes
// work on reload) and once a day pings the database so a quiet week never pauses a free project.
interface Env { ASSETS: Fetcher; SUPABASE_URL: string; SUPABASE_ANON_KEY: string }

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return env.ASSETS.fetch(request);
  },
  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return;
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/get_public_invoice`, {
      method: "POST",
      headers: { apikey: env.SUPABASE_ANON_KEY, "content-type": "application/json" },
      body: JSON.stringify({ p_token: "keep-alive" }),
    });
    console.log("keep-alive", res.status);
  },
} satisfies ExportedHandler<Env>;

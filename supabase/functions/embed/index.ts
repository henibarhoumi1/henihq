// Makes the meaning fingerprint (embedding) of notes that don't have one yet, with Supabase's built-in
// gte-small model: nothing leaves Supabase. Runs as the signed-in person, so the database's own rules
// decide which notes it can see; anyone else gets nothing.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const model = new Supabase.ai.Session("gte-small");
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-hq-device",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const auth = req.headers.get("Authorization") ?? "";
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth, "x-hq-device": req.headers.get("x-hq-device") ?? "" } },
  });
  const { data: notes, error } = await db.from("notes").select("id, title, body, tags").is("embedding", null).eq("sealed", false).limit(25);
  if (error) return Response.json({ error: error.message }, { status: 400, headers: cors });
  let done = 0;
  for (const n of notes ?? []) {
    const text = [n.title, n.body, (n.tags ?? []).join(" ")].filter(Boolean).join("\n").slice(0, 2000);
    if (!text.trim()) continue;
    const embedding = await model.run(text, { mean_pool: true, normalize: true });
    const { error: e } = await db.from("notes").update({ embedding: JSON.stringify(embedding) }).eq("id", n.id);
    if (!e) done++;
  }
  return Response.json({ done, left: Math.max(0, (notes?.length ?? 0) - done) }, { headers: cors });
});

import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import type { Plugin } from "vite";

// The browser may only load code from HQ itself and talk to HQ's database and the food database.
// Written into index.html at build time (so the browser tests check it too), with the real database address.
function securityPolicy(): Plugin {
  return {
    name: "hq-security-policy",
    transformIndexHtml(html, ctx) {
      if (ctx.server) return html; // the dev server needs its own live-reload connection
      const db = process.env.VITE_SUPABASE_URL || "https://fbkocnopyalltlluddvv.supabase.co";
      const policy = [
        "default-src 'self'",
        "script-src 'self' 'wasm-unsafe-eval'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https:",
        // The whiteboard library fetches its handwriting fonts from esm.sh (it ignores the local copy). Fonts only.
        "font-src 'self' data: https://esm.sh",
        `connect-src 'self' ${db} https://world.openfoodfacts.org blob: data:`,
        "worker-src 'self' blob:",
        "media-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "manifest-src 'self'",
      ].join("; ");
      return html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
    },
  };
}

export default defineConfig({
  plugins: [react(), securityPolicy()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@supabase/realtime-js": fileURLToPath(new URL("./src/lib/no-realtime.ts", import.meta.url)),
    },
  },
  build: {
    target: "safari14", // iPhone XR and newer
    manifest: true, // lets scripts/budget.mjs tell HQ's own section files from libraries
    rollupOptions: {
      output: {
        // Libraries in their own files: they rarely change, so a new HQ version only downloads the app code.
        manualChunks(id) {
          if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(id)) return "react";
          if (/node_modules\/@supabase\//.test(id)) return "supabase";
          if (/node_modules\/@tanstack\//.test(id)) return "query";
        },
      },
    },
  },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});

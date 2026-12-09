import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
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

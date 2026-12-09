import { defineConfig } from "@playwright/test";

// Browser tests run against a production build that talks to a fake Supabase (tests/e2e/fake.ts).
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: true,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:4173", deviceScaleFactor: 1 },
  projects: [
    { name: "macbook", use: { viewport: { width: 1440, height: 900 } } },
    { name: "laptop", use: { viewport: { width: 1280, height: 800 } } },
    { name: "iphone-xr", use: { viewport: { width: 414, height: 896 }, isMobile: true, hasTouch: true } },
    { name: "small-phone", use: { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command:
      "VITE_SUPABASE_URL=https://demo.supabase.co VITE_SUPABASE_ANON_KEY=demo npx vite build --outDir .e2e-dist && npx vite preview --outDir .e2e-dist --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});

import { defineConfig, devices } from "@playwright/test";

// A port of its own, so the suite never attaches to a `next dev` already
// running on 3000 with real Supabase settings.
const PORT = 3210;
// `localhost`, not 127.0.0.1: `next dev` treats any other host as a
// cross-origin dev client and blocks its HMR socket with a warning.
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Playwright runs this through a shell, so plain `npm` resolves on Windows
    // as well as Linux and macOS.
    command: `npm run dev -- --port ${PORT}`,
    url: `${BASE_URL}/preview`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      // Point Supabase at a closed local port. The smoke paths hold no session,
      // so nothing should call it, and if something does it cannot reach
      // production. No credentials are needed to run this suite.
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_e2e_smoke",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});

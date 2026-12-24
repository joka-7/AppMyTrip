import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: "http://localhost:5173",
    trace: "on-first-retry",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    // Catch layout/overflow regressions that only show up on a phone-sized
    // viewport — the app's primary surface for shared-trip links.
    { name: "mobile-chrome", use: { ...devices["Pixel 5"] } },
  ],
  webServer: {
    command: "npm run dev -- --port 5173 --strictPort",
    url: "http://localhost:5173",
    reuseExistingServer: !process.env.CI,
    // Any non-empty id turns Drive on; e2e/mockDrive.ts answers in Google's place.
    env: { VITE_GOOGLE_CLIENT_ID: "e2e-client-id" },
  },
});

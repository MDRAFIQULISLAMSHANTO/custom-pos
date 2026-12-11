import { defineConfig, devices } from "@playwright/test";

// Needs the local Supabase stack with seed data: `npm run db:start && npm run db:reset && npm run db:env`.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  // Against a hosted Supabase project in another region, a sign-in through
  // the real form (lockout check, sign-in, context, redirect, first render)
  // can take longer than Playwright's default 5s on `next dev`.
  expect: { timeout: 15_000 },
  // A test that signs in and then follows a few redirects can need more than
  // the default 30s on that setup, even though each step is within 15s.
  timeout: 60_000,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "phone-360", use: { ...devices["Pixel 5"], viewport: { width: 360, height: 780 } } },
    { name: "tablet-10in", use: { ...devices["Galaxy Tab S4"], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000/login",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});

import { defineConfig, devices } from "@playwright/test";
import { E2E_JWT_SECRET, e2eToken } from "./e2e/support/auth";

// Separate ports from `npm run dev` (3000 / 5173), so the E2E servers can run
// while your normal dev servers are open.
const API_PORT = 3100;
const WEB_PORT = 5174;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  // every test resets the one shared test database, so run them one at a time
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never" }]],

  use: {
    // the React dev server; its Vite proxy forwards /api to the test API
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },

  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],

  // boots both servers before the tests and stops them afterwards
  webServer: [
    {
      // real Express app + in-memory MongoDB with seed data (e2e/support/server.ts)
      command: "npx ts-node --transpile-only e2e/support/server.ts",
      url: `http://localhost:${API_PORT}/api/v1/health`,
      env: { E2E_API_PORT: String(API_PORT), JWT_SECRET: E2E_JWT_SECRET },
      reuseExistingServer: !process.env.CI,
      // the first run may download the MongoDB binary
      timeout: 180_000,
      stdout: "pipe",
    },
    {
      command: `npm --prefix client run dev -- --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      // the app is signed in as the student the scenarios talk about
      env: {
        API_PROXY_TARGET: `http://localhost:${API_PORT}`,
        VITE_API_TOKEN: e2eToken("user-456"),
      },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});

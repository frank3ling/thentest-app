import { defineConfig, devices } from '@playwright/test'

// Ports are configurable so E2E runs don't collide with other local projects:
//   E2E_WEB_PORT=5174 E2E_API_PORT=3001 npm run test:e2e
// Existing servers are only reused on explicit request (E2E_REUSE_SERVER=1) — otherwise a
// foreign app on the same port would be tested instead of ThenTest.
const webPort = process.env.E2E_WEB_PORT || '5173'
const apiPort = process.env.E2E_API_PORT || '3000'
const reuseExistingServer = process.env.E2E_REUSE_SERVER === '1'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1, // Keep E2E sequential to prevent SQLite database locks and test pollution
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${webPort}`,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  // Start BOTH the API (fresh migrated + seeded DB) and the frontend, so E2E no
  // longer depends on a manually started, pre-seeded backend (F-API-132).
  webServer: [
    {
      command: 'npm run e2e:serve',
      url: `http://localhost:${apiPort}/api/v1/health`,
      reuseExistingServer,
      cwd: '../api',
      timeout: 120_000,
      env: {
        DATABASE_PATH: './data/e2e.db',
        JWT_SECRET: 'e2e_test_secret_at_least_32_characters_long',
        API_PORT: apiPort,
      },
    },
    {
      command: 'npm run dev',
      url: `http://localhost:${webPort}`,
      reuseExistingServer,
      cwd: './',
      env: {
        WEB_PORT: webPort,
        API_PORT: apiPort,
      },
    },
  ],
})

import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1, // Keep E2E sequential to prevent SQLite database locks and test pollution
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5173',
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
      url: 'http://localhost:3000/api/v1/health',
      reuseExistingServer: !process.env.CI,
      cwd: '../api',
      timeout: 120_000,
      env: {
        DATABASE_PATH: './data/e2e.db',
        JWT_SECRET: 'e2e_test_secret_at_least_32_characters_long',
        API_PORT: '3000',
      },
    },
    {
      command: 'npm run dev',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
      cwd: './',
    },
  ],
})

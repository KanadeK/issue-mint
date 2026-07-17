import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4318/issue-mint/';

export default defineConfig({
  testDir: './tests/preview',
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node scripts/serve-pages.mjs',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30_000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});

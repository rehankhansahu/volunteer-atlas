import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  retries: 0,
  timeout: 45_000,
  expect: {
    timeout: 15_000,
  },
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(process.env.CI ? {} : { channel: 'chrome' }),
      },
    },
  ],
  webServer: [
    {
      command: 'npm run start --workspace=apps/api',
      cwd: '../..',
      url: 'http://127.0.0.1:4000/api/v1',
      env: {
        ...process.env,
        NODE_ENV: 'test',
      },
      timeout: 60_000,
      reuseExistingServer: true,
    },
    {
      command: 'npm run start --workspace=apps/web',
      cwd: '../..',
      url: 'http://127.0.0.1:3000',
      timeout: 60_000,
      reuseExistingServer: true,
    },
  ],
});

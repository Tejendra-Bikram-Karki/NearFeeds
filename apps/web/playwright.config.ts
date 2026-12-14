import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// Same root .env as the apps; variables already set (CI) win.
const rootEnv = resolve(import.meta.dirname, '../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const port = 3000;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
    // Set PLAYWRIGHT_CHANNEL=chrome to use an installed Chrome instead of the bundled Chromium.
    ...(process.env['PLAYWRIGHT_CHANNEL'] ? { channel: process.env['PLAYWRIGHT_CHANNEL'] } : {}),
    // Or point at any Chromium binary with PLAYWRIGHT_EXECUTABLE_PATH.
    ...(process.env['PLAYWRIGHT_EXECUTABLE_PATH']
      ? { launchOptions: { executablePath: process.env['PLAYWRIGHT_EXECUTABLE_PATH'] } }
      : {}),
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      // The built API (pnpm build). Rate limits are off so repeated runs from
      // one machine do not trip them; integration tests cover the limits.
      command: 'node ../api/dist/main.js',
      url: 'http://localhost:4000/api/v1/health/live',
      env: { RATE_LIMITS_ENABLED: 'false', LOG_LEVEL: 'warn', SWAGGER_ENABLED: 'false' },
      reuseExistingServer: !process.env['CI'],
      timeout: 60_000,
    },
    {
      command: 'pnpm start',
      url: `http://localhost:${port}`,
      reuseExistingServer: !process.env['CI'],
      timeout: 60_000,
    },
  ],
});

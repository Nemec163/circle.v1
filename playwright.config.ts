import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.CIRCLE_E2E_ADMIN_PORT ?? 3000);
const baseURL =
  process.env.CIRCLE_E2E_ADMIN_BASE_URL ?? `http://127.0.0.1:${port}`;
const useExistingServer = process.env.CIRCLE_E2E_USE_EXISTING_SERVER === '1';

export default defineConfig({
  testDir: './e2e/playwright',
  outputDir: './test-results/playwright',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'test-results/playwright-report' }],
  ],
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  webServer: useExistingServer
    ? undefined
    : {
        command: 'pnpm --filter @circle/admin dev',
        env: {
          ...process.env,
          ADMIN_AUTH_MODE: process.env.ADMIN_AUTH_MODE ?? 'stub',
          ADMIN_PUBLIC_BASE_URL:
            process.env.ADMIN_PUBLIC_BASE_URL ?? `http://localhost:${port}`,
          ADMIN_SESSION_SECRET:
            process.env.ADMIN_SESSION_SECRET ??
            'circle-local-e2e-session-secret-000000000000',
          NEXT_PUBLIC_API_BASE_URL:
            process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3001',
          PORT: String(port),
        },
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        url: `${baseURL}/sign-in`,
      },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-chromium-layout',
      use: { ...devices['Pixel 7'] },
    },
  ],
});

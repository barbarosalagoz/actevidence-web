import { defineConfig, devices } from '@playwright/test';

const PORT = 4321;
// E2E_API=1: the site is built with PUBLIC_ENV__API_BASE and tested against the real API, PostgreSQL
// and Mailpit (started by CI or by `infra/compose.yml`). Otherwise: the static site on its own.
const withApi = process.env.E2E_API === '1';

export default defineConfig({
  testDir: 'e2e',
  testMatch: withApi ? 'api.e2e.ts' : '**/*.e2e.ts',
  testIgnore: withApi ? [] : ['api.e2e.ts'],
  fullyParallel: !withApi,
  ...(withApi ? { workers: 1 } : {}),
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Serves dist/client with Cloudflare's own static-asset handling (_headers, trailing slash, 404).
  webServer: {
    command: 'npm run preview',
    url: `http://127.0.0.1:${PORT}/`,
    // Always start fresh: wrangler dev caches the asset manifest, so a reused server can serve a stale build.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});

import { defineConfig, devices } from '@playwright/test';

const PORT = 4321;
// E2E_API=1: the site is built with PUBLIC_ENV__API_BASE and tested against the real API, PostgreSQL
// and Mailpit (started by CI or by `infra/compose.yml`).
// E2E_SITE=1: the same, with the API using Cloudflare Turnstile's public test keys and the assistant on
// (against a mock of the Anthropic API): the storage inventory and the assistant end to end
// (`infra/compose.site-e2e.yml`).
// Otherwise: the static site on its own.
// E2E_BASE_URL=https://actevidence.tech: the storage inventory against the live website, read-only
// (workflow storage-inventory-live, manual): no local server, no form submission, no chat message.
const liveBase = process.env.E2E_BASE_URL;
const withApi = process.env.E2E_API === '1';
const withSite = process.env.E2E_SITE === '1' || !!liveBase;
const connected = ['api.e2e.ts', 'storage-inventory.e2e.ts', 'assistant-live.e2e.ts'];

export default defineConfig({
  testDir: 'e2e',
  testMatch: liveBase
    ? 'storage-inventory.e2e.ts'
    : withSite
      ? ['storage-inventory.e2e.ts', 'assistant-live.e2e.ts']
      : withApi
        ? 'api.e2e.ts'
        : '**/*.e2e.ts',
  testIgnore: withApi || withSite ? [] : connected,
  fullyParallel: !(withApi || withSite),
  ...(withApi || withSite ? { workers: 1 } : {}),
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL: liveBase ?? `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Serves dist/client with Cloudflare's own static-asset handling (_headers, trailing slash, 404).
  ...(liveBase
    ? {}
    : {
        webServer: {
          command: 'npm run preview',
          url: `http://127.0.0.1:${PORT}/`,
          // Always start fresh: wrangler dev caches the asset manifest, so a reused server can serve a stale build.
          reuseExistingServer: false,
          timeout: 120_000,
        },
      }),
});

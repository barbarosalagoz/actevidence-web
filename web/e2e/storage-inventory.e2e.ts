// Measures everything the site stores in a real browser: cookies (every domain), and localStorage,
// sessionStorage, IndexedDB and Cache Storage in every frame. Every page must store nothing. With the
// assistant built (PUBLIC_ENV__ASSISTANT=1), the one exception is Cloudflare Turnstile's security entry,
// inside Turnstile's own frame, on /assistant/ and only after the visitor started the assistant.
// Turnstile runs with Cloudflare's public testing site key (always passes), so this test needs internet
// access to challenges.cloudflare.com; the API is simulated.
import { expect, test, type Page } from '@playwright/test';
import { ALL_ROUTES, assistantEnabled } from './routes';

const API = 'http://127.0.0.1:8080';
/** Cloudflare's documented testing site key that always passes, with a visible widget. */
const TURNSTILE_TEST_SITE_KEY = '1x00000000000000000000AA';
/** The only entry allowed anywhere, and only on /assistant/ after "Start the assistant". */
const TURNSTILE_ENTRY = { kind: 'localStorage', origin: 'https://challenges.cloudflare.com', name: 'cf.turnstile.u' };

interface Entry {
  kind: string;
  origin: string;
  name: string;
}

async function measure(page: Page): Promise<Entry[]> {
  const entries: Entry[] = (await page.context().cookies()).map((c) => ({
    kind: 'cookie',
    origin: c.domain,
    name: c.name,
  }));
  for (const frame of page.frames()) {
    const found = await frame
      .evaluate(async () => {
        const out: { kind: string; origin: string; name: string }[] = [];
        const origin = location.origin;
        try {
          for (let i = 0; i < localStorage.length; i++)
            out.push({ kind: 'localStorage', origin, name: localStorage.key(i)! });
          for (let i = 0; i < sessionStorage.length; i++)
            out.push({ kind: 'sessionStorage', origin, name: sessionStorage.key(i)! });
        } catch {
          // storage not accessible in this frame
        }
        try {
          for (const db of await indexedDB.databases()) out.push({ kind: 'indexedDB', origin, name: db.name ?? '' });
        } catch {
          // no IndexedDB access
        }
        try {
          for (const name of await caches.keys()) out.push({ kind: 'cacheStorage', origin, name });
        } catch {
          // no Cache Storage access (non-secure context)
        }
        return out;
      })
      .catch(() => []);
    entries.push(...found);
  }
  return entries;
}

test('the measurement sees storage when there is some', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem('probe', '1');
    sessionStorage.setItem('probe', '1');
    document.cookie = 'probe=1; path=/';
  });
  const kinds = (await measure(page)).map((e) => `${e.kind}:${e.name}`).sort();
  expect(kinds).toEqual(['cookie:probe', 'localStorage:probe', 'sessionStorage:probe']);
});

for (const route of ALL_ROUTES) {
  test(`${route} stores nothing in the browser`, async ({ page }) => {
    await page.goto(route, { waitUntil: 'networkidle' });
    expect(await measure(page)).toEqual([]);
  });
}

test('the assistant: only Turnstile’s security entry, and only after starting it', async ({ page }) => {
  test.skip(!assistantEnabled, 'the assistant is built only with PUBLIC_ENV__ASSISTANT=1');
  const thirdParty = new Set<string>();
  page.on('request', (r) => {
    const host = new URL(r.url()).hostname;
    if (host !== '127.0.0.1') thirdParty.add(host);
  });
  await page.route(`${API}/v1/chat/status`, (r) =>
    r.fulfill({
      json: {
        available: true,
        turnstileSiteKey: TURNSTILE_TEST_SITE_KEY,
        turnstileAction: 'chat_session',
        maxMessageChars: 500,
        maxTurns: 10,
        paths: [],
      },
    }),
  );
  await page.goto('/assistant/', { waitUntil: 'networkidle' });
  expect(await measure(page)).toEqual([]);
  expect([...thirdParty]).toEqual([]);

  await page.getByRole('button', { name: 'Start the assistant' }).click();
  await expect(page.getByLabel('Your question')).toBeEnabled();
  // Let Turnstile load in its frame and run its check.
  await expect
    .poll(() => page.frames().some((f) => f.url().startsWith('https://challenges.cloudflare.com/')), {
      timeout: 30_000,
    })
    .toBe(true);
  await page.waitForTimeout(5_000);

  const measured = await measure(page);
  const unexpected = measured.filter(
    (e) => !(e.kind === TURNSTILE_ENTRY.kind && e.origin === TURNSTILE_ENTRY.origin && e.name === TURNSTILE_ENTRY.name),
  );
  expect(unexpected).toEqual([]);
  expect([...thirdParty]).toEqual(['challenges.cloudflare.com']);
});

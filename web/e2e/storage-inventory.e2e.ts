// Storage inventory (E2E_SITE=1): the real site, API and Cloudflare Turnstile (public test keys), with a
// mock of the Anthropic API. One browser session loads every page, sends the contact form and has a
// conversation with the AI assistant, then records everything stored in the browser by any origin:
// cookies (all domains), localStorage, sessionStorage, IndexedDB and Cache Storage, in every frame,
// including Turnstile's cross-origin iframe.
//
// With E2E_BASE_URL (the live website, manual workflow storage-inventory-live) it is read-only: it opens
// the form and the assistant, so Turnstile and Cloudflare's edge run, but sends nothing.
//
// Fails if anything is stored that is not in src/content/storage-inventory.ts (which the cookies page is
// built from), or if any listed entry is not strictly necessary. Writes the measurement to
// test-results/storage-inventory.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { storageInventory, type StorageKind } from '../src/content/storage-inventory';
import { ROUTES } from './routes';

interface Observed {
  kind: StorageKind;
  host: string;
  name: string;
  /** Cookies only. */
  expires?: number;
  httpOnly?: boolean;
  step: string;
}

const LIVE = !!process.env.E2E_BASE_URL;
const observed = new Map<string, Observed>();

function record(o: Observed) {
  const key = `${o.kind}|${o.host}|${o.name}`;
  if (!observed.has(key)) observed.set(key, o);
}

/** Everything every frame of the page can see, plus all cookies of the context. */
async function snapshot(context: BrowserContext, page: Page, step: string) {
  for (const c of await context.cookies()) {
    record({
      kind: 'cookie',
      host: c.domain.replace(/^\./, ''),
      name: c.name,
      expires: c.expires,
      httpOnly: c.httpOnly,
      step,
    });
  }
  for (const frame of page.frames()) {
    const url = frame.url();
    if (!/^https?:/.test(url)) continue;
    const host = new URL(url).host;
    const found = await frame
      .evaluate(async () => {
        const out: { kind: string; name: string }[] = [];
        try {
          for (let i = 0; i < localStorage.length; i++) out.push({ kind: 'localStorage', name: localStorage.key(i)! });
        } catch {
          /* storage blocked in this frame */
        }
        try {
          for (let i = 0; i < sessionStorage.length; i++)
            out.push({ kind: 'sessionStorage', name: sessionStorage.key(i)! });
        } catch {
          /* storage blocked in this frame */
        }
        try {
          for (const db of await indexedDB.databases()) out.push({ kind: 'indexedDB', name: db.name ?? '(unnamed)' });
        } catch {
          /* not available */
        }
        try {
          for (const name of await caches.keys()) out.push({ kind: 'cacheStorage', name });
        } catch {
          /* not available (insecure context) */
        }
        return out;
      })
      .catch(() => []);
    for (const f of found) record({ kind: f.kind as StorageKind, host, name: f.name, step });
  }
}

/** Turnstile renders its iframe inside a shadow root: wait for the frame, then for its token. */
async function turnstileDone(page: Page) {
  await expect
    .poll(() => page.frames().some((f) => f.url().startsWith('https://challenges.cloudflare.com/')), {
      timeout: 20_000,
    })
    .toBe(true);
  const token = expect
    .poll(
      () =>
        page.evaluate(() =>
          [...document.querySelectorAll<HTMLInputElement>('input[name="cf-turnstile-response"]')].some((i) => i.value),
        ),
      { timeout: 20_000 },
    )
    .toBe(true);
  // On the live site a real challenge may hold a headless browser; what it stores is still recorded.
  if (LIVE) await token.catch(() => undefined);
  else await token;
}

function matching(o: Observed) {
  return storageInventory.find((e) => e.kind === o.kind && e.host.test(o.host) && e.match.test(o.name));
}

test.describe.configure({ mode: 'serial' });

test('everything stored in the browser is listed and strictly necessary', async ({ browser }) => {
  test.setTimeout(180_000);
  const context = await browser.newContext();
  const page = await context.newPage();
  const cspViolations: string[] = [];
  await page.addInitScript(() =>
    document.addEventListener('securitypolicyviolation', (e) =>
      console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`),
    ),
  );
  page.on('console', (m) => m.type() === 'error' && m.text().startsWith('CSP') && cspViolations.push(m.text()));

  // 1. Every page.
  for (const route of ROUTES) {
    await page.goto(route, { waitUntil: 'networkidle' });
    await snapshot(context, page, `page ${route}`);
  }

  // 2. The contact form, with Turnstile, submitted.
  await page.goto('/contact/', { waitUntil: 'networkidle' });
  await page.locator('#f-name').focus();
  const values: Record<string, string> = {
    name: 'Inventory Test',
    email: `inventory+${Date.now()}@example.com`,
    company: 'Example Co',
    website: 'example.com',
    system: 'Support chat assistant',
    touchpoint: 'Website chat',
    markets: 'EU',
    message: 'Storage inventory run: please ignore this request.',
  };
  for (const [name, value] of Object.entries(values)) await page.locator(`#f-${name}`).fill(value);
  await page.locator('#f-consent').check();
  await turnstileDone(page);
  await page.waitForTimeout(3_500); // minimum dwell time enforced by the server
  await snapshot(context, page, 'contact form with Turnstile');
  if (!LIVE) {
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page).toHaveURL(/\/contact\/thanks\/$/, { timeout: 20_000 });
    await snapshot(context, page, 'contact form sent');
  }

  // 3. The AI assistant: open it, pass Turnstile, have a two-message conversation.
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Ask our AI assistant' }).click();
  const dialog = page.getByRole('dialog', { name: 'ActEvidence AI assistant' });
  await expect(dialog).toBeVisible();
  await turnstileDone(page); // Turnstile runs inside the chat window
  await snapshot(context, page, 'assistant open with Turnstile');
  for (const question of LIVE ? [] : ['Where is the sample report?', 'And how do I reach a person?']) {
    await dialog.getByLabel('Your question').fill(question);
    await dialog.getByRole('button', { name: 'Send' }).click();
    await expect(dialog.locator('.ae-chat__msg--assistant').last()).toContainText('/sample-report/', {
      timeout: 20_000,
    });
  }
  await snapshot(context, page, 'assistant conversation');
  await page.keyboard.press('Escape');
  await page.goto('/sample-report/', { waitUntil: 'networkidle' });
  await snapshot(context, page, 'after the conversation');
  await context.close();

  const measured = [...observed.values()].sort((a, b) =>
    `${a.kind}${a.host}${a.name}`.localeCompare(`${b.kind}${b.host}${b.name}`),
  );
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/storage-inventory.json', `${JSON.stringify(measured, null, 2)}\n`);
  console.log(`Storage inventory (${measured.length} item(s)):\n${JSON.stringify(measured, null, 2)}`);

  expect(cspViolations).toEqual([]);
  const unlisted = measured.filter((o) => !matching(o)).map((o) => `${o.kind} ${o.host} ${o.name} (${o.step})`);
  expect(unlisted, 'stored in the browser but not in src/content/storage-inventory.ts').toEqual([]);
  // No banner and no consent mechanism: every item must be strictly necessary. A new non-essential
  // item fails here until it is removed (or consent is built and this rule is changed deliberately).
  const nonEssential = storageInventory.filter((e) => !e.strictlyNecessary).map((e) => e.name);
  expect(nonEssential, 'non-essential storage needs opt-in consent first').toEqual([]);
  // Our own origin stores nothing at all. (On the live site Cloudflare's edge can set cookies on our
  // domain; those are caught above as unlisted until they are measured and listed.)
  if (!LIVE) {
    const firstParty = measured.filter((o) => o.host.startsWith('127.0.0.1') || o.host.endsWith('actevidence.tech'));
    expect(firstParty, 'the site itself stores nothing').toEqual([]);
  }
});

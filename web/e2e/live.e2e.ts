// Runs only with LIVE_BASE set (the live-check workflow): the deployed site in a real browser.
import { expect, test } from '@playwright/test';
import { ROUTES, UNPUBLISHED_PATHS } from './routes';

const BASE = process.env.LIVE_BASE ?? '';
const HOST = BASE && new URL(BASE).hostname;
test.skip(!BASE, 'Set LIVE_BASE to check the deployed site');

for (const route of ROUTES) {
  test(`live ${route}: 200, no third-party requests, no CSP violations, no storage`, async ({ page, context }) => {
    const problems: string[] = [];
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (e) => {
        console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`);
      });
    });
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
    page.on('pageerror', (e) => problems.push(String(e)));
    page.on('request', (r) => {
      if (new URL(r.url()).hostname !== HOST) problems.push(`third-party request: ${r.url()}`);
    });
    const res = await page.goto(route, { waitUntil: 'networkidle' });
    expect(res?.status()).toBe(200);
    expect(problems).toEqual([]);
    expect(await context.cookies()).toEqual([]);
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  });
}

test('live 404 page', async ({ page }) => {
  const res = await page.goto('/does-not-exist/');
  expect(res?.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('This page does not exist.');
});

test('live draft terms and direct artifacts are unavailable', async ({ request }) => {
  for (const path of UNPUBLISHED_PATHS) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(404);
    expect(await response.text(), path).not.toMatch(/\[TO COMPLETE|data-placeholder|Draft pending legal review/);
  }
});

const VIEWPORTS = { desktop: { width: 1280, height: 900 }, mobile: { width: 390, height: 844 } } as const;
for (const [vp, size] of Object.entries(VIEWPORTS)) {
  for (const [name, path] of Object.entries({ home: '/', contact: '/contact/' })) {
    test(`screenshot ${name} ${vp}`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto(path, { waitUntil: 'networkidle' });
      await page.screenshot({ path: `live-screenshots/${name}-${vp}.png`, fullPage: true });
    });
  }
}

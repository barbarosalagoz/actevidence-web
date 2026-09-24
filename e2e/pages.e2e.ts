import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ROUTES } from './routes';

/** Collects CSP violations, console errors and any request leaving the site's own origin. */
async function watch(page: Page) {
  const problems: string[] = [];
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname) && url.protocol !== 'data:') {
      problems.push(`third-party request: ${r.url()}`);
    }
  });
  return problems;
}

for (const route of ROUTES) {
  test.describe(route, () => {
    test('renders with metadata, no errors, no third-party requests', async ({ page }) => {
      const problems = await watch(page);
      const res = await page.goto(route, { waitUntil: 'networkidle' });
      expect(res?.status()).toBe(200);
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page).toHaveTitle(/ActEvidence/);
      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
      expect(canonical).toBe(`https://actevidence.tech${route}`);
      expect(await page.locator('meta[name="description"]').getAttribute('content')).toBeTruthy();
      expect(await page.locator('meta[property="og:image"]').getAttribute('content')).toContain('/og/');
      expect(problems).toEqual([]);
    });

    test('has no WCAG 2.2 A/AA violations', async ({ page }) => {
      await page.goto(route);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
    });

    test('fits a 360px screen without horizontal scrolling', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto(route);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
}

test('every internal link resolves', async ({ page, request }) => {
  const links = new Set<string>();
  for (const route of ROUTES) {
    await page.goto(route);
    for (const href of await page.locator('a[href^="/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')!))) {
      links.add(href.split('#')[0]!);
    }
  }
  for (const href of links) {
    const res = await request.get(href, { maxRedirects: 0 });
    expect(res.status(), href).toBe(200);
  }
});

test('in-page anchors on the sample report point to existing ids', async ({ page }) => {
  await page.goto('/sample-report/');
  const missing = await page
    .locator('a[href^="#"]')
    .evaluateAll((as) =>
      as.map((a) => a.getAttribute('href')!.slice(1)).filter((id) => id && !document.getElementById(id)),
    );
  expect(missing).toEqual([]);
});

test('unknown routes return a real 404 page', async ({ page }) => {
  const res = await page.goto('/does-not-exist/');
  expect(res?.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('This page does not exist.');
});

test('static pages send security headers', async ({ request }) => {
  const res = await request.get('/');
  const h = res.headers();
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(h['strict-transport-security']).toContain('max-age=');
});

test('page CSP uses hashes, never unsafe-inline, and only the contact page allows Turnstile', async ({ page }) => {
  for (const route of ROUTES) {
    await page.goto(route);
    const csp = (await page.locator('meta[http-equiv="content-security-policy"]').getAttribute('content')) ?? '';
    expect(csp, route).toContain('script-src');
    expect(csp, route).not.toContain('unsafe-inline');
    expect(csp.includes('challenges.cloudflare.com'), route).toBe(route === '/contact/');
  }
});

test('the illustrative sample card is labelled on the home page', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Illustrative example', { exact: true })).toBeVisible();
});

test('the resource article shows a last-reviewed date and official sources', async ({ page }) => {
  await page.goto('/resources/article-50-in-practice/');
  await expect(page.getByText('Last reviewed', { exact: true })).toBeVisible();
  const sources = page.locator('.article__sources a');
  await expect(sources).toHaveCount(3);
  for (const href of await sources.evaluateAll((as) => as.map((a) => a.getAttribute('href')!))) {
    expect(href).toMatch(/^https:\/\/(ai-act-service-desk|digital-strategy)\.ec\.europa\.eu\//);
  }
});

test('skip link moves focus to main content', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);
});

test('mobile menu opens with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/');
  const menu = page.locator('details.site-nav--compact summary');
  await menu.focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('navigation', { name: 'Main (mobile)' }).getByRole('link', { name: 'Sample Report' }),
  ).toBeVisible();
});

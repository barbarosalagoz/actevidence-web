import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ALL_ROUTES, assistantEnabled } from './routes';

const formEnabled = process.env.PUBLIC_ENV__CONTACT_FORM === '1';
// Pages that load a script: the connected form, and the assistant's starter on /assistant/.
const HYDRATED = new Set([...(formEnabled ? ['/contact/'] : []), ...(assistantEnabled ? ['/assistant/'] : [])]);

async function watch(page: Page) {
  const problems: string[] = [];
  const scripts: string[] = [];
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.hostname !== '127.0.0.1') problems.push(`third-party request: ${r.url()}`);
    if (r.resourceType() === 'script') scripts.push(url.pathname);
  });
  return { problems, scripts };
}

for (const route of ALL_ROUTES) {
  test.describe(route, () => {
    test('renders with metadata, no errors, no third-party requests', async ({ page }) => {
      const { problems, scripts } = await watch(page);
      const res = await page.goto(route, { waitUntil: 'networkidle' });
      expect(res?.status()).toBe(200);
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page).toHaveTitle(/ActEvidence/);
      expect(await page.locator('link[rel="canonical"]').getAttribute('href')).toBe(`https://actevidence.tech${route}`);
      expect(await page.locator('meta[name="description"]').getAttribute('content')).toBeTruthy();
      expect(await page.locator('meta[property="og:image"]').getAttribute('content')).toBe(
        'https://actevidence.tech/og/actevidence-og.png',
      );
      expect(problems).toEqual([]);
      // HTML-only pages ship no JavaScript at all.
      if (!HYDRATED.has(route)) expect(scripts).toEqual([]);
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
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(
        0,
      );
    });
  });
}

test('header, footer and favicon use the official mark files', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('header img[data-official-mark="light"]')).toHaveAttribute(
    'src',
    '/brand/actevidence-mark.svg',
  );
  await expect(page.locator('footer img[data-official-mark="dark"]')).toHaveAttribute(
    'src',
    '/brand/actevidence-mark-on-dark.svg',
  );
  await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute('href', '/favicon.svg');
  const pairs: [string, string][] = [
    ['/brand/actevidence-mark.svg', 'actevidence-mark.svg'],
    ['/brand/actevidence-mark-on-dark.svg', 'actevidence-mark-on-dark.svg'],
    ['/favicon.svg', 'actevidence-favicon.svg'],
  ];
  for (const [served, file] of pairs) {
    const body = await (await request.get(served)).body();
    expect(body.equals(readFileSync(new URL(`../../brand/${file}`, import.meta.url))), served).toBe(true);
  }
});

test('every internal link resolves', async ({ page, request }) => {
  const links = new Set<string>();
  for (const route of ALL_ROUTES) {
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

test('security headers and a strict CSP without unsafe-inline', async ({ request }) => {
  for (const path of ['/', '/contact/', '/sample-report/']) {
    const h = (await request.get(path)).headers();
    const csp = h['content-security-policy'] ?? '';
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
    // Launch value; raised once the site has run a week without problems (docs/DEPLOY.md).
    expect(h['strict-transport-security']).toBe('max-age=86400; includeSubDomains');
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(h['permissions-policy']).toContain('camera=()');
    expect(h['cross-origin-opener-policy']).toBe('same-origin');
    expect(h['cross-origin-resource-policy']).toBe('same-origin');
  }
});

test('security.txt, robots.txt and sitemap.xml are published', async ({ request }) => {
  const sec = await (await request.get('/.well-known/security.txt')).text();
  expect(sec).toMatch(/^Contact: mailto:hello@actevidence\.tech$/m);
  expect(sec).toMatch(/^Expires: /m);
  expect(await (await request.get('/robots.txt')).text()).toContain('Sitemap: https://actevidence.tech/sitemap.xml');
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain('<loc>https://actevidence.tech/sample-report/</loc>');
  expect(sitemap).not.toContain('/contact/thanks/');
  expect(sitemap).not.toContain('/terms/');
  expect(sitemap).toContain('<loc>https://actevidence.tech/imprint/</loc>');
});

test('the illustrative sample card is labelled on the home page', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Illustrative example', { exact: true })).toBeVisible();
});

test('the resource article shows a last-reviewed date and official sources', async ({ page }) => {
  await page.goto('/resources/article-50-in-practice/');
  await expect(page.getByText('Last reviewed', { exact: true })).toBeVisible();
  const sources = page.locator('[data-sources] a');
  await expect(sources).toHaveCount(3);
});

test('skip link moves focus to main content', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);
});

test('mobile menu opens with the keyboard and needs no JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 800 } });
  const page = await context.newPage();
  await page.goto('/');
  await page.locator('details summary').focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('navigation', { name: 'Main (mobile)' }).getByRole('link', { name: 'Sample Report' }),
  ).toBeVisible();
  await context.close();
});

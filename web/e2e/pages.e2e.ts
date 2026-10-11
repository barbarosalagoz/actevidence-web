import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { findDraftExposure } from '../scripts/draft-exposure.mjs';
import { ENGLISH_ONLY, PAIRS, ROUTES, TURKISH_ROUTES, UNPUBLISHED_PATHS } from './routes';

const formEnabled = process.env.PUBLIC_ENV__CONTACT_FORM === '1';
const HYDRATED = new Set(formEnabled ? ['/contact/'] : []);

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

for (const route of ROUTES) {
  test.describe(route, () => {
    test('renders with metadata, no errors, no third-party requests, no cookies, no storage', async ({
      page,
      context,
    }) => {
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
      expect(await context.cookies()).toEqual([]);
      expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
      await expect(page.locator('html')).toHaveAttribute('lang', route.startsWith('/tr/') ? 'tr' : 'en');
    });

    // The site stays dark under either device preference. Check its rendered colours and accessibility in both.
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`stays dark with no WCAG 2.2 A/AA violations (${colorScheme} device preference)`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        await page.goto(route);
        await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(14, 23, 38)');
        await expect(page.locator('body')).toHaveCSS('color', 'rgb(233, 230, 221)');
        expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark');
        await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1);
        await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0E1726');
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();
        expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
      });
    }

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
  await expect(page.locator('header img[data-official-mark="dark"]')).toHaveAttribute(
    'src',
    '/brand/actevidence-mark-on-dark.svg',
  );
  await expect(page.locator('footer img[data-official-mark="dark"]')).toHaveAttribute(
    'src',
    '/brand/actevidence-mark-on-dark.svg',
  );
  await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute('href', '/favicon.svg');
  // Both dark grounds keep the same official on-dark mark when the device preference changes.
  const rendered = (scope: string) =>
    page
      .locator(`${scope} img[data-official-mark]`)
      .evaluate((img: HTMLImageElement) => new URL(img.currentSrc).pathname);
  expect(await rendered('header')).toBe('/brand/actevidence-mark-on-dark.svg');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => rendered('header')).toBe('/brand/actevidence-mark-on-dark.svg');
  expect(await rendered('footer')).toBe('/brand/actevidence-mark-on-dark.svg');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => rendered('header')).toBe('/brand/actevidence-mark-on-dark.svg');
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

test('draft terms and direct artifacts return 404 through Cloudflare static-asset handling', async ({ request }) => {
  for (const path of UNPUBLISHED_PATHS) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(404);
    expect(await response.text(), path).not.toMatch(/\[TO COMPLETE|data-placeholder|Draft pending legal review/);
  }
});

test('Cloudflare duplicate-slash normalization cannot expose draft terms', async ({ request }) => {
  const redirect = await request.get('/terms//', { maxRedirects: 0 });
  expect(redirect.status()).toBe(307);
  expect(redirect.headers().location).toBe('/terms/');
  const response = await request.get('/terms//');
  expect(new URL(response.url()).pathname).toBe('/terms/');
  expect(response.status()).toBe(404);
  expect(await response.text()).not.toMatch(/\[TO COMPLETE|data-placeholder|Draft pending legal review/);
});

test('the entire public build excludes draft terms files, routes and text', async () => {
  expect(await findDraftExposure(new URL('../dist/client/', import.meta.url).pathname)).toEqual([]);
});

test('security headers and a strict CSP without unsafe-inline', async ({ request }) => {
  for (const path of ['/', '/contact/', '/sample-report/', '/pricing/', '/tr/', '/tr/fiyatlar/', '/tr/gizlilik/']) {
    const h = (await request.get(path)).headers();
    const csp = h['content-security-policy'] ?? '';
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
    // Launch value; raised once the site has run a week without problems (docs/DEPLOY.md).
    expect(h['strict-transport-security']).toBe('max-age=31536000; includeSubDomains');
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(h['permissions-policy']).toContain('camera=()');
    expect(h['cross-origin-opener-policy']).toBe('same-origin');
    expect(h['cross-origin-resource-policy']).toBe('same-origin');
  }
});

test('security.txt, robots.txt and sitemap.xml are published', async ({ request }) => {
  const sec = await (await request.get('/.well-known/security.txt')).text();
  expect(sec).toMatch(/^Contact: mailto:barbaros@actevidence\.tech$/m);
  expect(sec).toMatch(/^Expires: /m);
  expect(await (await request.get('/robots.txt')).text()).toContain('Sitemap: https://actevidence.tech/sitemap.xml');
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain('<loc>https://actevidence.tech/sample-report/</loc>');
  expect(sitemap).not.toContain('/contact/thanks/');
  expect(sitemap).not.toContain('/terms/');
  expect(sitemap).toContain('<loc>https://actevidence.tech/imprint/</loc>');
  expect(sitemap).toContain('<loc>https://actevidence.tech/pricing/</loc>');
  for (const route of TURKISH_ROUTES) expect(sitemap).toContain(`<loc>https://actevidence.tech${route}</loc>`);
  expect(sitemap).toContain('<xhtml:link rel="alternate" hreflang="tr" href="https://actevidence.tech/tr/fiyatlar/"/>');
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

const SITE = 'https://actevidence.tech';
const alternate = (page: Page, lang: string) => page.locator(`link[rel="alternate"][hreflang="${lang}"]`);

for (const [en, tr] of PAIRS) {
  test(`${en} and ${tr} name each other with hreflang, and x-default is English`, async ({ page }) => {
    for (const route of [en, tr]) {
      await page.goto(route);
      await expect(alternate(page, 'en')).toHaveAttribute('href', `${SITE}${en}`);
      await expect(alternate(page, 'tr')).toHaveAttribute('href', `${SITE}${tr}`);
      await expect(alternate(page, 'x-default')).toHaveAttribute('href', `${SITE}${en}`);
      await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute(
        'content',
        route === tr ? 'tr_TR' : 'en_GB',
      );
    }
  });
}

test('English-only pages carry no hreflang and link to the Turkish home page', async ({ page }) => {
  for (const route of ENGLISH_ONLY) {
    await page.goto(route);
    await expect(page.locator('link[rel="alternate"][hreflang]')).toHaveCount(0);
    await expect(page.locator('footer').getByRole('link', { name: 'Türkçe' })).toHaveAttribute('href', '/tr/');
  }
});

test('the language switch is a plain link: no JavaScript, no cookie, no redirect', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, locale: 'tr-TR' });
  const page = await context.newPage();
  // A Turkish browser still gets English at the English address: the address alone decides the language.
  const res = await page.goto('/pricing/');
  expect(res?.status()).toBe(200);
  expect(res?.request().redirectedFrom()).toBeNull();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const toTurkish = page.getByRole('navigation', { name: 'Main', exact: true }).getByRole('link', { name: 'Türkçe' });
  await expect(toTurkish).toHaveAttribute('href', '/tr/fiyatlar/');
  await expect(toTurkish).toHaveAttribute('lang', 'tr');
  await toTurkish.click();
  await expect(page).toHaveURL(/\/tr\/fiyatlar\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
  await page.getByRole('navigation', { name: 'Ana menü', exact: true }).getByRole('link', { name: 'English' }).click();
  await expect(page).toHaveURL(/\/pricing\/$/);
  // Coming back to the English home page shows English again: nothing remembered the choice.
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(await context.cookies()).toEqual([]);
  await context.close();
});

test('Turkish pages link only to Turkish pages, apart from the language link', async ({ page }) => {
  const englishPaths = new Set<string>([...PAIRS.map(([en]) => en), ...ENGLISH_ONLY]);
  for (const route of TURKISH_ROUTES) {
    await page.goto(route);
    const hrefs = await page
      .locator('a[href^="/"]:not([hreflang="en"])')
      .evaluateAll((as) => as.map((a) => a.getAttribute('href')!.split(/[?#]/)[0]!));
    expect(
      hrefs.filter((href) => englishPaths.has(href)),
      route,
    ).toEqual([]);
  }
});

test('the approved disclaimers appear word for word', async ({ page }) => {
  await page.goto('/article-50-review/');
  await expect(page.locator('footer')).toContainText(
    'Not a legal opinion, a formal audit or a compliance certificate.',
  );
  await expect(page.locator('main')).toContainText('This is a technical readiness review, not legal advice.');
  await page.goto('/tr/madde-50-incelemesi/');
  await expect(page.locator('footer')).toContainText('Hukuki görüş, resmî denetim ya da uyum sertifikası değildir.');
  await expect(page.locator('main')).toContainText('Bu bir teknik hazırlık incelemesidir, hukuki görüş değildir.');
});

test('the pricing pages list every price, with the launch offer on the review only', async ({ page }) => {
  await page.goto('/pricing/');
  const main = page.locator('main');
  for (const text of ['€990', 'from · per system', '+€390', '€2,500–4,900', '€1,500', 'excluding VAT']) {
    await expect(main).toContainText(text);
  }
  await expect(main.getByText('Launch price for our first 10 clients: €690')).toHaveCount(1);
  await page.goto('/tr/fiyatlar/');
  for (const text of [
    '24.900 TL',
    'başlangıç fiyatı · sistem başına',
    '+9.900 TL',
    '60.000–120.000 TL',
    '39.900 TL',
    'KDV',
  ]) {
    await expect(main).toContainText(text);
  }
  await expect(main.getByText('İlk 10 müşterimize lansman fiyatı: 19.900 TL + KDV')).toHaveCount(1);
  // The large figure is the amount alone and stays on one line, on a phone too.
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const route of ['/tr/fiyatlar/', '/tr/madde-50-incelemesi/', '/pricing/']) {
      await page.goto(route);
      const figure =
        route === '/tr/fiyatlar/'
          ? page.getByText('60.000–120.000 TL', { exact: true })
          : main.getByText(route === '/pricing/' ? '€2,500–4,900' : '24.900 TL', { exact: true });
      const box = (await figure.first().boundingBox())!;
      const lineHeight = await figure.first().evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
      expect(box.height, `${route} at ${width}px`).toBeLessThan(lineHeight * 1.5);
      // …and its text stays inside its card (measured on the text itself, not on its box).
      const overflow = await figure.first().evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const text = range.getBoundingClientRect();
        const card = el.closest('li, [class*="card"]')!.getBoundingClientRect();
        return text.right - (card.right - 16);
      });
      expect(overflow, `${route} at ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});

test('the home page and the header link to pricing, in both languages', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('main a[href="/pricing/"]').first()).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Main', exact: true }).getByRole('link', { name: 'Pricing' }),
  ).toHaveAttribute('href', '/pricing/');
  await page.goto('/tr/');
  await expect(page.locator('main a[href="/tr/fiyatlar/"]').first()).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Ana menü', exact: true }).getByRole('link', { name: 'Fiyatlar' }),
  ).toHaveAttribute('href', '/tr/fiyatlar/');
});

test('the old starting price is gone from every page', async ({ page }) => {
  for (const route of ROUTES) {
    await page.goto(route);
    expect(await page.locator('body').innerText(), route).not.toMatch(/€\s?490\b/);
  }
});

test('the header stays on one line at every width, in both languages', async ({ page }) => {
  for (const width of [360, 768, 1024, 1199, 1200, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const [route, main] of [
      ['/', 'Main'],
      ['/tr/', 'Ana menü'],
    ] as const) {
      const at = `${route} at ${width}px`;
      await page.goto(route);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        at,
      ).toBeLessThanOrEqual(0);
      expect((await page.getByRole('banner').boundingBox())!.height, at).toBeLessThan(80);
      const nav = page.getByRole('navigation', { name: main, exact: true });
      // The full navigation from 1200px, the menu button below; never both, never neither.
      await expect(nav).toBeVisible({ visible: width >= 1200 });
      await expect(page.locator('header details summary')).toBeVisible({ visible: width < 1200 });
      if (width < 1200) continue;
      // No label wraps onto a second line and nothing is pushed outside the header.
      for (const link of await nav.getByRole('link').all()) {
        const box = (await link.boundingBox())!;
        expect(box.height, `${at}: "${await link.innerText()}"`).toBeLessThan(50);
        expect(box.x + box.width, `${at}: "${await link.innerText()}"`).toBeLessThanOrEqual(width);
      }
      const heights = await nav.locator('li a').evaluateAll((as) => as.map((a) => a.getBoundingClientRect().height));
      expect(Math.max(...heights), at).toBeLessThan(30);
    }
  }
});

test('the Turkish mobile menu opens with the keyboard and needs no JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 800 } });
  const page = await context.newPage();
  await page.goto('/tr/');
  await page.locator('details summary').focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('navigation', { name: 'Ana menü (mobil)' });
  await expect(menu.getByRole('link', { name: 'Örnek Rapor' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'English' })).toHaveAttribute('href', '/');
  await context.close();
});

test('the Turkish skip link moves focus to main content', async ({ page }) => {
  await page.goto('/tr/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'İçeriğe geç' })).toBeFocused();
});

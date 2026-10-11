import { expect, test } from '@playwright/test';

const journeys = [
  {
    home: '/',
    training: '/team-training/',
    partnerships: '/partnerships/',
    contact: '/contact/',
    review: '/article-50-review/',
    reviewEntries: ['/article-50-review/', '/pricing/', '/sample-report/', '/resources/article-50-in-practice/'],
  },
  {
    home: '/tr/',
    training: '/tr/ekip-egitimi/',
    partnerships: '/tr/is-birlikleri/',
    contact: '/tr/iletisim/',
    review: '/tr/madde-50-incelemesi/',
    reviewEntries: [
      '/tr/madde-50-incelemesi/',
      '/tr/fiyatlar/',
      '/tr/ornek-rapor/',
      '/tr/kaynaklar/uygulamada-madde-50/',
    ],
  },
];

for (const paths of journeys) {
  for (const [device, viewport] of Object.entries({
    desktop: { width: 1440, height: 1000 },
    mobile: { width: 390, height: 844 },
  })) {
    for (const javaScriptEnabled of [true, false]) {
      test(`${paths.home} review CTAs target the review card on ${device}, JavaScript ${javaScriptEnabled}`, async ({
        browser,
      }) => {
        const context = await browser.newContext({ javaScriptEnabled, viewport, reducedMotion: 'reduce' });
        try {
          const page = await context.newPage();
          const destination = `${paths.contact}?topic=review#review-inquiry`;
          for (const entry of paths.reviewEntries) {
            await page.goto(entry);
            const links = page.locator('main a[href*="?topic=review"]');
            const count = await links.count();
            expect(count, entry).toBe(entry === paths.review ? 2 : 1);
            for (let i = 0; i < count; i++) {
              await page.goto(entry);
              await expect(links.nth(i)).toHaveAttribute('href', destination);
              await links.nth(i).click();
              const url = new URL(page.url());
              expect(`${url.pathname}${url.search}${url.hash}`).toBe(destination);
              const card = page.locator('#review-inquiry');
              await expect(card).toBeInViewport();
              await expect(card).toHaveJSProperty('id', 'review-inquiry');
              await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
              // The heading must be inside the viewport and clear of the sticky header, not merely
              // somewhere on the contact page. Browser automation can inspect a no-JS document.
              await expect
                .poll(async () => {
                  const heading = (await card.locator('h2').boundingBox())!;
                  const header = (await page.getByRole('banner').boundingBox())!;
                  return heading.y >= header.y + header.height && heading.y + heading.height <= viewport.height;
                })
                .toBe(true);
              await expect(card.locator('a[href^="mailto:"]')).toHaveAttribute(
                'href',
                /^mailto:barbaros@actevidence\.tech\?subject=.+/,
              );
            }
          }
        } finally {
          await context.close();
        }
      });
    }
  }

  test(`${paths.home} offers training first and keeps review as its second hero journey`, async ({ page }) => {
    await page.goto(paths.home);
    const heroLinks = page.locator('section[aria-labelledby="hero-title"] .btn');
    await expect(heroLinks).toHaveCount(2);
    await expect(heroLinks.nth(0)).toHaveAttribute('href', `${paths.contact}?topic=workshop#training-inquiry`);
    await expect(heroLinks.nth(1)).toHaveAttribute('href', paths.review);
    await heroLinks.nth(0).click();
    await expect(page).toHaveURL(new RegExp(`${paths.contact}\\?topic=workshop#training-inquiry$`));
    await expect(page.locator('#training-inquiry')).toBeInViewport();
  });

  test(`${paths.training} scopes each proposed program and isolates legacy workshop pricing`, async ({ page }) => {
    await page.goto(paths.training);
    const programs = page.locator('article[id^="program-"]');
    await expect(programs).toHaveCount(3);
    for (const program of await programs.all()) {
      await expect(program.locator('dt')).toHaveCount(3);
      await expect(program.locator('h4')).toHaveCount(2);
      await expect(program).not.toContainText(/€|\bTL\b/);
    }
    await expect(programs.nth(2)).toContainText(/specialist|uzman/);
    await expect(page.locator('section[aria-labelledby="workshop-title"]')).toContainText(/Article 50|Madde 50/);
    await expect(page.locator('section[aria-labelledby="workshop-title"]')).toContainText(/€1,500|39\.900 TL/);
  });

  test(`${paths.contact} has two usable mailto journeys without JavaScript`, async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(paths.contact);
    const subjects = new Set<string>();
    for (const id of ['training', 'review']) {
      const link = page.locator(`#${id}-inquiry a[href^="mailto:"]`);
      await expect(link).toBeVisible();
      const href = new URL((await link.getAttribute('href'))!);
      expect(href.pathname).toBe('barbaros@actevidence.tech');
      const subject = href.searchParams.get('subject');
      expect(subject).toBeTruthy();
      subjects.add(subject!);
    }
    expect(subjects.size).toBe(2);
    await context.close();
  });

  test(`${paths.partnerships} can reach the training inquiry and its translation`, async ({ page }) => {
    await page.goto(paths.partnerships);
    await expect(page.locator('main a.btn').first()).toHaveAttribute(
      'href',
      `${paths.contact}?topic=workshop#training-inquiry`,
    );
    const alternate = paths.home === '/' ? '/tr/is-birlikleri/' : '/partnerships/';
    await expect(page.locator('footer a[hreflang]')).toHaveAttribute('href', alternate);
  });

  test(`${paths.home} training pages fit tablet and desktop widths`, async ({ page }) => {
    for (const width of [768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of [paths.home, paths.training, paths.partnerships, paths.contact]) {
        await page.goto(path);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
          `${path} at ${width}px`,
        ).toBeLessThanOrEqual(0);
      }
    }
  });
}

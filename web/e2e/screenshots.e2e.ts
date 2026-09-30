// Generates PR screenshots in ../docs/screenshots/. Run with `npm run screenshots`; skipped otherwise.
import { expect, test, type Page } from '@playwright/test';

test.skip(!process.env.SCREENSHOTS, 'Set SCREENSHOTS=1 to generate screenshots');

const VIEWPORTS = { desktop: { width: 1280, height: 900 }, mobile: { width: 390, height: 844 } } as const;
const PAGES = {
  home: '/',
  'article-50-review': '/article-50-review/',
  'sample-report': '/sample-report/',
  about: '/about/',
  contact: '/contact/',
  imprint: '/imprint/',
  pricing: '/pricing/',
  // Every Turkish page, under docs/screenshots/tr/.
  'tr/ana-sayfa': '/tr/',
  'tr/madde-50-incelemesi': '/tr/madde-50-incelemesi/',
  'tr/fiyatlar': '/tr/fiyatlar/',
  'tr/ekip-egitimi': '/tr/ekip-egitimi/',
  'tr/ornek-rapor': '/tr/ornek-rapor/',
  'tr/hakkimizda': '/tr/hakkimizda/',
  'tr/kaynaklar': '/tr/kaynaklar/',
  'tr/uygulamada-madde-50': '/tr/kaynaklar/uygulamada-madde-50/',
  'tr/iletisim': '/tr/iletisim/',
  'tr/gizlilik': '/tr/gizlilik/',
  'tr/cerezler': '/tr/cerezler/',
  'tr/kunye': '/tr/kunye/',
} as const;
const formEnabled = process.env.PUBLIC_ENV__CONTACT_FORM === '1';
const dir = '../docs/screenshots';

async function fillForm(page: Page) {
  const values: Record<string, string> = {
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    company: 'Example Ltd',
    website: 'example.com',
    system: 'Help-centre chat assistant',
    touchpoint: 'Website chat and iOS app',
    markets: 'EU',
    message: 'Please review the AI disclosure in our chat assistant on web and mobile.',
  };
  for (const [name, value] of Object.entries(values)) await page.locator(`#f-${name}`).fill(value);
  await page.locator('#f-consent').check();
}

for (const [vp, size] of Object.entries(VIEWPORTS)) {
  test.describe(vp, () => {
    // bypassCSP only here: full-page captures need the sticky header un-stuck via an injected style.
    test.use({ viewport: size, bypassCSP: true });
    test.beforeEach(async ({ page }) => {
      page.on('load', () => void page.addStyleTag({ content: 'header{position:static!important}' }).catch(() => {}));
    });

    for (const [name, path] of Object.entries(PAGES)) {
      test(`page ${name}`, async ({ page }) => {
        await page.goto(path, { waitUntil: 'networkidle' });
        await page.screenshot({ path: `${dir}/${name}-${vp}.png`, fullPage: true });
      });
    }

    test('form: validation errors', async ({ page }) => {
      test.skip(!formEnabled, 'the form is built only with PUBLIC_ENV__CONTACT_FORM=1');
      await page.goto('/contact/', { waitUntil: 'networkidle' });
      await page.locator('#f-email').fill('not-an-email');
      await page.getByRole('button', { name: 'Send request' }).click();
      await expect(page.locator('#error-summary')).toBeVisible();
      await page.screenshot({ path: `${dir}/form-errors-${vp}.png`, fullPage: true });
    });

    test('form: not connected (P1)', async ({ page }) => {
      test.skip(!formEnabled, 'the form is built only with PUBLIC_ENV__CONTACT_FORM=1');
      await page.goto('/contact/', { waitUntil: 'networkidle' });
      await fillForm(page);
      await page.getByRole('button', { name: 'Send request' }).click();
      await expect(page.locator('#form-status')).toBeVisible();
      await page.screenshot({ path: `${dir}/form-not-connected-${vp}.png` });
    });
  });
}

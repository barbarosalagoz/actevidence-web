// Generates PR screenshots in ../docs/screenshots/: every page, desktop and mobile, with a light device
// preference and (under dark/) a dark device preference. Both render the dark site. Run with `npm run screenshots`;
// skipped otherwise. PNGs are palette-quantised
// with sharp so the committed set stays small.
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';

test.skip(!process.env.SCREENSHOTS, 'Set SCREENSHOTS=1 to generate screenshots');

const VIEWPORTS = { desktop: { width: 1280, height: 900 }, mobile: { width: 390, height: 844 } } as const;
const SCHEMES = ['light', 'dark'] as const;
const PAGES = {
  home: '/',
  'article-50-review': '/article-50-review/',
  pricing: '/pricing/',
  'team-training': '/team-training/',
  partnerships: '/partnerships/',
  'sample-report': '/sample-report/',
  about: '/about/',
  resources: '/resources/',
  'article-50-in-practice': '/resources/article-50-in-practice/',
  contact: '/contact/',
  'contact-thanks': '/contact/thanks/',
  privacy: '/privacy/',
  cookies: '/cookies/',
  imprint: '/imprint/',
  terms: '/terms/',
  // Every Turkish page, under docs/screenshots/tr/.
  'tr/ana-sayfa': '/tr/',
  'tr/madde-50-incelemesi': '/tr/madde-50-incelemesi/',
  'tr/fiyatlar': '/tr/fiyatlar/',
  'tr/ekip-egitimi': '/tr/ekip-egitimi/',
  'tr/is-birlikleri': '/tr/is-birlikleri/',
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

async function shot(page: Page, file: string, fullPage = true) {
  const png = await page.screenshot({ fullPage });
  await sharp(png).png({ palette: true, quality: 90, effort: 7 }).toFile(file);
}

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

for (const scheme of SCHEMES) {
  const out = scheme === 'dark' ? `${dir}/dark` : dir;
  for (const [vp, size] of Object.entries(VIEWPORTS)) {
    test.describe(`${scheme} ${vp}`, () => {
      // bypassCSP only here: full-page captures need the sticky header un-stuck via an injected style.
      test.use({ viewport: size, bypassCSP: true, colorScheme: scheme });
      test.beforeEach(async ({ page }) => {
        page.on('load', () => void page.addStyleTag({ content: 'header{position:static!important}' }).catch(() => {}));
      });

      for (const [name, path] of Object.entries(PAGES)) {
        test(`page ${name}`, async ({ page }) => {
          await page.goto(path, { waitUntil: 'networkidle' });
          await shot(page, `${out}/${name}-${vp}.png`);
        });
      }

      test('form: validation errors', async ({ page }) => {
        test.skip(!formEnabled, 'the form is built only with PUBLIC_ENV__CONTACT_FORM=1');
        await page.goto('/contact/', { waitUntil: 'networkidle' });
        await page.locator('#f-email').fill('not-an-email');
        await page.getByRole('button', { name: 'Send request' }).click();
        await expect(page.locator('#error-summary')).toBeVisible();
        await shot(page, `${out}/form-errors-${vp}.png`);
      });

      test('form: not connected (P1)', async ({ page }) => {
        test.skip(!formEnabled, 'the form is built only with PUBLIC_ENV__CONTACT_FORM=1');
        await page.goto('/contact/', { waitUntil: 'networkidle' });
        await fillForm(page);
        await page.getByRole('button', { name: 'Send request' }).click();
        await expect(page.locator('#form-status')).toBeVisible();
        await shot(page, `${out}/form-not-connected-${vp}.png`, false);
      });
    });
  }
}

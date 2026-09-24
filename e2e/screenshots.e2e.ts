// Generates the PR screenshots in docs/screenshots/. Run with `npm run screenshots`; skipped otherwise.
import { expect, test, type Page } from '@playwright/test';

test.skip(!process.env.SCREENSHOTS, 'Set SCREENSHOTS=1 to generate screenshots');

const VIEWPORTS = { desktop: { width: 1280, height: 900 }, mobile: { width: 390, height: 844 } } as const;
const PAGES = { home: '/', 'article-50-review': '/article-50-review/', 'sample-report': '/sample-report/' } as const;
const dir = 'docs/screenshots';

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
      page.on(
        'load',
        () => void page.addStyleTag({ content: '.site-header{position:static!important}' }).catch(() => {}),
      );
    });

    for (const [name, path] of Object.entries(PAGES)) {
      test(`page ${name}`, async ({ page }) => {
        await page.goto(path, { waitUntil: 'networkidle' });
        await page.screenshot({ path: `${dir}/${name}-${vp}.png`, fullPage: true });
      });
    }

    test('form: empty', async ({ page }) => {
      await page.goto('/contact/');
      await page.screenshot({ path: `${dir}/form-empty-${vp}.png`, fullPage: true });
    });

    test('form: validation errors', async ({ page }) => {
      await page.goto('/contact/');
      await page.locator('#f-email').fill('not-an-email');
      await page.getByRole('button', { name: 'Send request' }).click();
      await expect(page.locator('#error-summary')).toBeVisible();
      await page.screenshot({ path: `${dir}/form-errors-${vp}.png`, fullPage: true });
    });

    test('form: not configured', async ({ page }) => {
      await page.goto('/contact/');
      await page.locator('#f-name').focus();
      await fillForm(page);
      await page.waitForTimeout(3_200);
      await page.getByRole('button', { name: 'Send request' }).click();
      await expect(page.locator('#form-status')).toBeVisible();
      await page.locator('#form-status').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${dir}/form-not-configured-${vp}.png` });
    });

    test('form: success', async ({ page }) => {
      // Mocked "sent" response: shows the success state a configured deployment produces.
      await page.route('**/api/review-request/', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body:
            route.request().method() === 'POST'
              ? '{"status":"sent","requestId":"demo"}'
              : '{"configured":false,"siteKey":null,"action":"review_request","ticket":"x"}',
        }),
      );
      await page.goto('/contact/');
      await fillForm(page);
      await page.getByRole('button', { name: 'Send request' }).click();
      await expect(page).toHaveURL(/thanks/);
      await page.screenshot({ path: `${dir}/form-success-${vp}.png` });
    });
  });
}

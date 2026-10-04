import { expect, test, type Page } from '@playwright/test';

async function fill(page: Page, overrides: Record<string, string> = {}) {
  const values = {
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    company: 'Example Ltd',
    website: 'example.com',
    system: 'Help-centre chat assistant',
    touchpoint: 'Website chat',
    markets: 'EU',
    message: 'Please review the disclosure in our chat assistant.',
    ...overrides,
  };
  for (const [name, value] of Object.entries(values)) await page.locator(`#f-${name}`).fill(value);
  await page.locator('#f-consent').check();
}

test.describe('review request form (P1: API not connected)', () => {
  test.skip(process.env.PUBLIC_ENV__CONTACT_FORM !== '1', 'the form is built only with PUBLIC_ENV__CONTACT_FORM=1');

  test.beforeEach(async ({ page }) => {
    await page.goto('/contact/', { waitUntil: 'networkidle' });
  });

  test('empty submit shows an error summary and inline errors', async ({ page }) => {
    await page.getByRole('button', { name: 'Send request' }).click();
    const summary = page.locator('#error-summary');
    await expect(summary).toBeVisible();
    await expect(summary).toBeFocused();
    await expect(summary.locator('li')).toHaveCount(9);
    await expect(page.locator('#f-name')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#f-name-error')).toHaveText('This field is required.');
  });

  test('error summary links move focus to the field', async ({ page }) => {
    await fill(page, { email: 'not-an-email' });
    await page.getByRole('button', { name: 'Send request' }).click();
    await page.locator('#error-summary a').first().click();
    await expect(page.locator('#f-email')).toBeFocused();
  });

  test('workshop requests do not require the review-only fields', async ({ page }) => {
    await page.goto('/contact/?topic=workshop', { waitUntil: 'networkidle' });
    await expect(page.getByLabel('Team workshop')).toBeChecked();
    await expect(page.locator('label[for="f-system"]')).toContainText('optional');
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.locator('#error-summary li')).toHaveCount(5);
  });

  test('a valid request says clearly that nothing was sent', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await fill(page);
    await page.getByRole('button', { name: 'Send request' }).click();
    const status = page.locator('#form-status');
    await expect(status).toBeVisible();
    await expect(status).toBeFocused();
    await expect(status).toContainText('This form is not connected yet');
    await expect(status).toContainText('nothing was sent');
    await expect(status.getByRole('link', { name: 'barbaros@actevidence.tech' })).toBeVisible();
    expect(requests).toEqual([]);
  });

  test('nothing is written to browser storage', async ({ page }) => {
    await fill(page);
    await page.getByRole('button', { name: 'Send request' }).click();
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length)).toBe(0);
  });
});

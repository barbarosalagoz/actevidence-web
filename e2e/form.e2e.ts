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

test.describe('review request form', () => {
  test('empty submit shows an error summary and inline errors', async ({ page }) => {
    await page.goto('/contact/');
    await page.getByRole('button', { name: 'Send request' }).click();
    const summary = page.locator('#error-summary');
    await expect(summary).toBeVisible();
    await expect(summary).toBeFocused();
    await expect(summary.locator('li')).toHaveCount(9);
    await expect(page.locator('#f-name')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#f-name-error')).toHaveText('This field is required.');
  });

  test('error summary links move focus to the field', async ({ page }) => {
    await page.goto('/contact/');
    await fill(page, { email: 'not-an-email' });
    await page.getByRole('button', { name: 'Send request' }).click();
    await page.locator('#error-summary a').first().click();
    await expect(page.locator('#f-email')).toBeFocused();
  });

  test('workshop requests do not require the review-only fields', async ({ page }) => {
    await page.goto('/contact/?topic=workshop');
    await expect(page.getByLabel('Team workshop')).toBeChecked();
    await expect(page.locator('label[for="f-system"]')).toContainText('optional');
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.locator('#error-summary li')).toHaveCount(5);
  });

  test('without secrets the form says clearly that nothing was sent', async ({ page }) => {
    await page.goto('/contact/');
    await page.locator('#f-name').focus();
    await fill(page);
    await page.waitForTimeout(3_200); // minimum dwell time
    await page.getByRole('button', { name: 'Send request' }).click();
    const status = page.locator('#form-status');
    await expect(status).toBeVisible();
    await expect(status).toContainText('This form is not connected yet');
    await expect(status).toContainText('nothing was sent');
    await expect(status.getByRole('link', { name: 'hello@actevidence.tech' })).toBeVisible();
    await expect(page).toHaveURL(/\/contact\/$/);
  });

  test('submitting too quickly asks the visitor to try again', async ({ page }) => {
    await page.goto('/contact/');
    await fill(page);
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.locator('#form-status')).toContainText('That was quick');
  });

  test('shows the rate-limit state reported by the server', async ({ page }) => {
    await page.route('**/api/review-request/', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 429, contentType: 'application/json', body: '{"status":"rate_limited"}' })
        : route.continue(),
    );
    await page.goto('/contact/');
    await fill(page);
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.locator('#form-status')).toContainText('Too many requests');
  });

  test('goes to the thank-you page only when the server confirms delivery', async ({ page }) => {
    // Simulates a configured deployment; the real delivery path is covered by unit tests.
    await page.route('**/api/review-request/', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body:
          route.request().method() === 'POST'
            ? '{"status":"sent","requestId":"test"}'
            : '{"configured":false,"siteKey":null,"action":"review_request","ticket":"x"}',
      }),
    );
    await page.goto('/contact/');
    await fill(page);
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page).toHaveURL(/\/contact\/thanks\/$/);
    await expect(page.locator('h1')).toHaveText('Thank you. Your request was sent.');
  });

  test('nothing is written to browser storage', async ({ page }) => {
    await page.goto('/contact/');
    await fill(page);
    await page.getByRole('button', { name: 'Send request' }).click();
    const stored = await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length);
    expect(stored).toBe(0);
  });
});

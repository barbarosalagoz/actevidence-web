// Runs with E2E_API=1 against the real stack: the site (built with PUBLIC_ENV__API_BASE), the Rust API,
// PostgreSQL and Mailpit. Environment: API_BASE, STAFF_BASE, STAFF_TOKEN, MAILPIT_BASE.
import { expect, test, type Page } from '@playwright/test';

const API = process.env.API_BASE ?? 'http://127.0.0.1:8080';
const STAFF = process.env.STAFF_BASE ?? 'http://127.0.0.1:8081';
const STAFF_TOKEN = process.env.STAFF_TOKEN ?? '';
const MAILPIT = process.env.MAILPIT_BASE ?? 'http://127.0.0.1:8025';
const ORIGIN = 'http://127.0.0.1:4321';

async function fill(page: Page, email: string) {
  const values: Record<string, string> = {
    name: 'Grace Hopper',
    email,
    company: 'Compiler Co',
    website: 'example.com',
    system: 'Support chat assistant',
    touchpoint: 'Website chat',
    markets: 'EU',
    message: 'Please review the disclosure in our support chat assistant.',
  };
  for (const [name, value] of Object.entries(values)) await page.locator(`#f-${name}`).fill(value);
  await page.locator('#f-consent').check();
}

test.describe.configure({ mode: 'serial' });

test('a real submission is stored, audited and notified without personal data', async ({ page, request }) => {
  const violations: string[] = [];
  page.on('console', (m) => m.type() === 'error' && violations.push(m.text()));
  await page.addInitScript(() =>
    document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP ${e.violatedDirective}`)),
  );
  const email = `grace+${Date.now()}@example.com`;
  await page.goto('/contact/', { waitUntil: 'networkidle' });
  await page.locator('#f-name').focus(); // starts the form session
  await fill(page, email);
  await page.waitForTimeout(3_200); // minimum dwell time enforced by the server
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page).toHaveURL(/\/contact\/thanks\/$/);
  expect(violations).toEqual([]);

  // Staff listener sees the lead (staff credentials, separate port).
  const leads = await (
    await request.get(`${STAFF}/staff/v1/leads?limit=10`, { headers: { Authorization: `Bearer ${STAFF_TOKEN}` } })
  ).json();
  const lead = (leads as { email: string; website: string; id: string }[]).find((l) => l.email === email);
  expect(lead?.website).toBe('https://example.com/');

  // Notification arrives in Mailpit and contains the reference only.
  await expect
    .poll(
      async () => {
        const list = await (await request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(lead!.id)}`)).json();
        return (list as { messages_count: number }).messages_count;
      },
      { timeout: 15_000 },
    )
    .toBeGreaterThan(0);
  const list = (await (await request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(lead!.id)}`)).json()) as {
    messages: { ID: string; Subject: string }[];
  };
  expect(list.messages[0]!.Subject).toBe('[ActEvidence] New review request');
  const message = (await (await request.get(`${MAILPIT}/api/v1/message/${list.messages[0]!.ID}`)).json()) as {
    Text: string;
  };
  for (const pii of ['Grace', 'Hopper', email, 'Compiler Co', 'example.com']) expect(message.Text).not.toContain(pii);
});

test('submitting before the minimum dwell time is refused by the server', async ({ page }) => {
  await page.goto('/contact/', { waitUntil: 'networkidle' });
  await page.locator('#f-name').focus();
  await fill(page, 'fast@example.com');
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.locator('#form-status')).toContainText('That was quick');
});

test('the CSP allows exactly the API origin and Turnstile, the same on every page', async ({ request }) => {
  const csp = (await request.get('/contact/')).headers()['content-security-policy'] ?? '';
  expect(csp).toContain(`connect-src 'self' ${API};`);
  expect(csp).toContain("script-src 'self' https://challenges.cloudflare.com;");
  expect(csp).toContain('frame-src https://challenges.cloudflare.com;');
  expect(csp).not.toContain('unsafe');
  // The AI assistant opens on any page, so every page carries the same policy, and nothing more.
  for (const route of ['/', '/sample-report/', '/privacy/']) {
    expect((await request.get(route)).headers()['content-security-policy'], route).toBe(csp);
  }
});

test('the API enforces CORS, origin and generic errors', async ({ request }) => {
  const preflight = await request.fetch(`${API}/v1/review-requests`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' },
  });
  expect(preflight.headers()['access-control-allow-origin']).toBeUndefined();
  const ok = await request.fetch(`${API}/v1/review-requests`, {
    method: 'OPTIONS',
    headers: {
      Origin: ORIGIN,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type,x-csrf-token',
    },
  });
  expect(ok.headers()['access-control-allow-origin']).toBe(ORIGIN);

  const forged = await request.post(`${API}/v1/review-requests`, {
    headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    data: {},
  });
  expect(forged.status()).toBe(403);
  expect(await forged.json()).toEqual({ status: 'rejected' });
  expect(forged.headers()['x-content-type-options']).toBe('nosniff');
});

test('staff endpoints are not served on the public listener and need the token', async ({ request }) => {
  expect((await request.get(`${API}/staff/v1/leads`)).status()).toBe(404);
  expect((await request.get(`${STAFF}/staff/v1/leads`)).status()).toBe(401);
});

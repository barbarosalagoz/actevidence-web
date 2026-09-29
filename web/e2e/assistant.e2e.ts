// The AI assistant in a real browser, against a build with PUBLIC_ENV__ASSISTANT=1 and
// PUBLIC_ENV__API_BASE=http://127.0.0.1:8080. The API is simulated with Playwright's request routing
// (the Rust API's own behaviour is tested in api/tests/chat_api.rs), so these tests check the page:
// disclosure before any input, the permanent label, unavailability, the conversation, refusals,
// keyboard use and accessibility.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import { assistantEnabled, ROUTES } from './routes';

const API = 'http://127.0.0.1:8080';
const EMAIL = 'barbaros@actevidence.tech';
const GREETING = /I’m ActEvidence’s AI assistant\. I’m an AI, not a person\./;

test.skip(!assistantEnabled, 'the assistant is built only with PUBLIC_ENV__ASSISTANT=1');

const status = (overrides: Record<string, unknown> = {}) => ({
  available: true,
  turnstileSiteKey: null,
  turnstileAction: 'chat_session',
  maxMessageChars: 500,
  maxTurns: 10,
  paths: ['/article-50-review/', '/assistant/how-it-works/', '/sample-report/'],
  ...overrides,
});

function sse(events: [string, unknown][]) {
  return events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join('');
}

/** Simulates the API. Returns the message bodies the page sent. */
async function mockApi(page: Page, opts: { status?: object; reply?: [string, unknown][] } = {}) {
  const sent: unknown[] = [];
  await page.route(`${API}/v1/chat/status`, (r) => r.fulfill({ json: opts.status ?? status() }));
  await page.route(`${API}/v1/chat/session`, (r) => r.fulfill({ json: { chatToken: 'tok', expiresInSeconds: 1800 } }));
  await page.route(`${API}/v1/chat/messages`, (r: Route) => {
    sent.push(r.request().postDataJSON());
    return r.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
      body: sse(
        opts.reply ?? [
          ['delta', { text: 'The review starts from €490. ' }],
          ['delta', { text: 'See /article-50-review/.' }],
          ['done', { signature: 'sig-1', stopReason: 'end_turn' }],
        ],
      ),
    });
  });
  return sent;
}

test('the disclosure is shown before any input, without JavaScript too', async ({ browser }) => {
  for (const javaScriptEnabled of [false, true]) {
    const context = await browser.newContext({ javaScriptEnabled });
    const page = await context.newPage();
    await page.goto('/assistant/');
    const first = page.locator('[data-chat-list] > li').first();
    await expect(first).toContainText(GREETING);
    await expect(first).toContainText('can’t give legal advice');
    await expect(page.locator('.ae-chat__label-ai')).toHaveText('AI assistant');
    // Nothing can be typed before the assistant is started (and so after the disclosure).
    await expect(page.getByLabel('Your question')).toBeDisabled();
    await expect(
      page.getByRole('link', { name: /How our AI assistant works and what happens to your messages/ }),
    ).toHaveAttribute('href', '/assistant/how-it-works/');
    expect(await page.locator('html').getAttribute('lang')).toBe('en');
    if (!javaScriptEnabled) await expect(page.locator('.ae-chat__noscript')).toContainText(EMAIL);
    await context.close();
  }
});

test('nothing loads or runs until the visitor starts the assistant', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto('/assistant/', { waitUntil: 'networkidle' });
  expect(requests.filter((u) => u.includes('/chat/chat.js') || u.startsWith(API))).toEqual([]);
  expect(requests.filter((u) => new URL(u).hostname !== '127.0.0.1')).toEqual([]);
  await expect(page.getByRole('button', { name: 'Start the assistant' })).toBeVisible();
});

test('unavailable today: the cap is reached, or the API cannot be reached', async ({ page }) => {
  await mockApi(page, { status: status({ available: false, reason: 'cap_reached' }) });
  await page.goto('/assistant/');
  await page.getByRole('button', { name: 'Start the assistant' }).click();
  await expect(page.locator('[data-chat-list]')).toContainText(
    `The assistant is unavailable today. Please email ${EMAIL}.`,
  );
  await expect(page.getByRole('link', { name: EMAIL })).toHaveAttribute('href', `mailto:${EMAIL}`);
  await expect(page.locator('[data-chat-form]')).toBeHidden();
  await expect(page.locator('.ae-chat__label-ai')).toBeVisible();

  const offline = await page.context().newPage();
  await offline.route(`${API}/**`, (r) => r.abort());
  await offline.goto('/assistant/');
  await offline.getByRole('button', { name: 'Start the assistant' }).click();
  await expect(offline.locator('[data-chat-list]')).toContainText('The assistant is unavailable today.');
});

test('a conversation, by keyboard only', async ({ page }) => {
  const sent = await mockApi(page);
  await page.goto('/assistant/');
  const start = page.getByRole('button', { name: 'Start the assistant' });
  await start.focus();
  await page.keyboard.press('Enter');
  const input = page.getByLabel('Your question');
  await expect(input).toBeEnabled();
  await expect(input).toBeFocused();
  await page.keyboard.type('How much does a review cost?');
  await page.keyboard.press('Enter');
  const reply = page.locator('.ae-chat__msg--assistant').last();
  await expect(reply).toContainText('The review starts from €490. See /article-50-review/.');
  await expect(reply.getByRole('link', { name: '/article-50-review/' })).toHaveAttribute('href', '/article-50-review/');
  // The first message is still the disclosure, and the label is still there.
  await expect(page.locator('[data-chat-list] > li').first()).toContainText(GREETING);
  await expect(page.locator('.ae-chat__label-ai')).toBeVisible();
  // The next message carries the signed reply back; the disclosure itself is never sent.
  await page.keyboard.type('Thanks!');
  await page.keyboard.press('Enter');
  await expect(page.locator('.ae-chat__msg--assistant')).toHaveCount(3);
  expect(sent[1]).toEqual({
    chatToken: 'tok',
    messages: [
      { role: 'user', content: 'How much does a review cost?' },
      { role: 'assistant', content: 'The review starts from €490. See /article-50-review/.', signature: 'sig-1' },
      { role: 'user', content: 'Thanks!' },
    ],
  });
});

test('refused and blocked replies are replaced, never kept', async ({ page }) => {
  const sent = await mockApi(page, {
    reply: [
      ['delta', { text: 'I can’t' }],
      ['refused', {}],
    ],
  });
  await page.goto('/assistant/');
  await page.getByRole('button', { name: 'Start the assistant' }).click();
  await page.getByLabel('Your question').fill('Does our chatbot comply with Article 50?');
  await page.getByRole('button', { name: 'Send' }).click();
  const last = page.locator('.ae-chat__msg--assistant').last();
  await expect(last).toContainText(
    `I can’t help with that here. For questions about your case, please email ${EMAIL}.`,
  );
  await expect(last).not.toContainText('I can’tI can’t');
  await page.getByLabel('Your question').fill('And the price?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.ae-chat__msg--assistant')).toHaveCount(3);
  // The refused question left the history: only the new question is sent.
  expect((sent[1] as { messages: unknown[] }).messages).toEqual([{ role: 'user', content: 'And the price?' }]);
});

test('the assistant page has no WCAG 2.2 A/AA violations, before and during a conversation', async ({ page }) => {
  await mockApi(page);
  await page.goto('/assistant/');
  const axe = () =>
    new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect((await axe()).violations.map((v) => v.id)).toEqual([]);
  await page.getByRole('button', { name: 'Start the assistant' }).click();
  await page.getByLabel('Your question').fill('Hello');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.ae-chat__msg--assistant')).toHaveCount(2);
  expect((await axe()).violations.map((v) => v.id)).toEqual([]);
});

test('marketing pages only link to the assistant', async ({ page }) => {
  for (const route of ROUTES) {
    const scripts: string[] = [];
    page.on('request', (r) => r.resourceType() === 'script' && scripts.push(r.url()));
    await page.goto(route, { waitUntil: 'networkidle' });
    await expect(page.getByRole('link', { name: 'Ask our AI assistant' })).toHaveAttribute('href', '/assistant/');
    expect(scripts.filter((s) => s.includes('/chat/'))).toEqual([]);
    page.removeAllListeners('request');
  }
});

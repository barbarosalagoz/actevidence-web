// The AI assistant on the static site, with no API behind it: the loader, the no-JavaScript fallback,
// and the chat window falling back to the contact form. Connected behaviour: assistant-live.e2e.ts.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('without JavaScript the launcher is a plain link and /assistant/ explains what to do', async ({ request }) => {
  // Checked on the served HTML: what a browser without JavaScript gets.
  for (const route of ['/', '/team-training/', '/privacy/']) {
    const html = await (await request.get(route)).text();
    expect(html, route).toMatch(
      /<a class="chat-launcher" href="\/assistant\/" data-chat-launcher="">Ask our AI assistant<\/a>/,
    );
    expect(html, route).toContain('<script type="module" src="/chat/loader.js"></script>');
  }
  const assistant = await (await request.get('/assistant/')).text();
  expect(assistant).toMatch(/<button type="button" class="btn btn--primary" data-chat-launcher="" hidden="">/);
  expect(assistant).toMatch(
    /<noscript><p[^>]*>The assistant needs JavaScript\. You can reach a person through the <a href="\/contact\/">contact form<\/a>/,
  );
});

test('the loader turns the link into a button and loads the chat code on click only', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  await page.goto('/', { waitUntil: 'networkidle' });
  expect(requests).not.toContain('/chat/chat.js');
  const button = page.getByRole('button', { name: 'Ask our AI assistant' });
  await expect(button).toHaveAttribute('aria-haspopup', 'dialog');
  await button.click();
  await expect(page.getByRole('dialog', { name: 'ActEvidence AI assistant' })).toBeVisible();
  expect(requests).toContain('/chat/chat.js');
  expect(requests).toContain('/chat/chat.css');
});

test('without the API, the chat window says it is an AI and offers the contact form', async ({ page }) => {
  await page.goto('/assistant/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Start a chat with the AI assistant' }).click();
  const dialog = page.getByRole('dialog', { name: 'ActEvidence AI assistant' });
  await expect(dialog).toHaveAccessibleDescription('You are chatting with an AI assistant, not a person.');
  await expect(dialog).toContainText('isn’t available right now');
  await expect(dialog.getByRole('link', { name: 'Open the contact form' })).toHaveAttribute('href', '/contact/');
  await expect(dialog.getByLabel('Your question')).toBeHidden();
  const axe = await new AxeBuilder({ page })
    .include('.ae-chat')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('the chat window fits a 360px screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Ask our AI assistant' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

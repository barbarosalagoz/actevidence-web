// The verify page in a real browser (built with PUBLIC_ENV__VERIFY=1, PUBLIC_ENV__API_BASE=https://api.example.test
// and the fixture issuer). The API and Horizon are answered at the network layer: the page's own CSP, its
// requests and its storage are real.
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

test.skip(process.env.PUBLIC_ENV__VERIFY !== '1', 'the verify page is built only with PUBLIC_ENV__VERIFY=1');

const vectors = JSON.parse(
  readFileSync(new URL('../../shared/stellar-anchor-vectors.json', import.meta.url), 'utf8'),
).vectors;
const v = vectors[0];
const ID = '7k2m9x4p0q01';
const FILE = { name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('ActEvidence fixture report 1') };
const API = 'https://api.example.test';
const HORIZON = 'https://horizon-testnet.stellar.org';

const record = {
  publicId: ID,
  sha256: v.memo_hash,
  status: 'active',
  revokedReason: null,
  revokedAt: null,
  issuedAt: '2026-09-29T10:00:00Z',
  contentErasedAt: null,
  anchorState: 'confirmed',
  network: 'testnet',
  issuerAccount: v.issuer,
  txHash: v.tx_hash,
  ledger: 5001,
  anchoredAt: '2026-09-29T10:01:00Z',
  envelopeXdr: v.envelope_xdr,
};
const tx = {
  hash: v.tx_hash,
  successful: true,
  source_account: v.issuer,
  memo_type: 'hash',
  memo: Buffer.from(v.memo_hash, 'hex').toString('base64'),
  ledger: 5001,
  created_at: '2026-09-29T10:01:00Z',
};

async function fake(page: Page, horizonTx: object | 'down' = tx) {
  await page.route(`${API}/**`, (r) =>
    r.request().url() === `${API}/v1/verify/${ID}`
      ? r.fulfill({ json: record, headers: { 'access-control-allow-origin': '*' } })
      : r.fulfill({ status: 404, json: { status: 'not_found' }, headers: { 'access-control-allow-origin': '*' } }),
  );
  await page.route(`${HORIZON}/**`, (r) =>
    horizonTx === 'down'
      ? r.abort('connectionrefused')
      : r.fulfill({ json: horizonTx, headers: { 'access-control-allow-origin': '*' } }),
  );
}

/** Problems a visitor must never see: CSP violations, errors, and requests to anyone but us and Horizon. */
async function watch(page: Page) {
  const problems: string[] = [];
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) =>
      console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`),
    );
  });
  page.on(
    'console',
    (m) => m.type() === 'error' && !m.text().includes('ERR_CONNECTION_REFUSED') && problems.push(m.text()),
  );
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('request', (r) => {
    const host = new URL(r.url()).hostname;
    if (!['127.0.0.1', 'api.example.test', 'horizon-testnet.stellar.org'].includes(host))
      problems.push(`request to ${r.url()}`);
  });
  return problems;
}

async function noStorage(page: Page) {
  expect(await page.context().cookies()).toEqual([]);
  const stored = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    idb: (await indexedDB.databases()).length,
    caches: (await caches.keys()).length,
  }));
  expect(stored).toEqual({ local: 0, session: 0, idb: 0, caches: 0 });
}

test('the page says what it does before anything runs', async ({ page }) => {
  const problems = await watch(page);
  await page.goto('/verify/');
  await expect(page.locator('h1')).toHaveText('Verify an ActEvidence report');
  await expect(page.getByText('Test network: this page checks records on the Stellar test network.')).toBeVisible();
  await expect(page.getByLabel('Choose the report PDF')).toBeVisible();
  await expect(page.getByText("Your browser computes the file's fingerprint itself.")).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations,
  ).toEqual([]);
  expect(problems).toEqual([]);
});

test('verified on the Stellar test network, by keyboard, with every check shown and nothing stored', async ({
  page,
}) => {
  const problems = await watch(page);
  await fake(page);
  // The printed address, /verify/<id>, is served by the page (a rewrite, not a redirect).
  const res = await page.goto(`/verify/${ID}`);
  expect(res?.status()).toBe(200);
  expect(new URL(page.url()).pathname).toBe(`/verify/${ID}`);
  await expect(page.getByText(`Report ${ID}`)).toBeVisible();
  await page.getByLabel('Choose the report PDF').setInputFiles(FILE);
  await page.getByLabel('Choose the report PDF').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Check the file' })).toBeFocused();
  await page.keyboard.press('Enter');
  // The page runs on testnet: the text names the test network, never the public one.
  await expect(page.getByRole('heading', { name: 'Verified on the Stellar test network', exact: true })).toBeVisible();
  await expect(page.getByText('Your browser found the transaction on the Stellar test network.')).toBeVisible();
  await expect(page.locator('main')).not.toContainText('public network');
  await expect(page.getByText('Passed:', { exact: false })).toHaveCount(6);
  await expect(page.getByRole('link', { name: 'View the transaction on StellarExpert' })).toHaveAttribute(
    'href',
    `https://stellar.expert/explorer/testnet/tx/${v.tx_hash}`,
  );
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations,
  ).toEqual([]);
  await noStorage(page);
  expect(problems).toEqual([]);
});

test('a forged record cannot beat the chain', async ({ page }) => {
  const problems = await watch(page);
  await fake(page, { ...tx, memo: Buffer.alloc(32, 7).toString('base64') });
  await page.goto(`/verify/?id=${ID}`);
  await page.getByLabel('Choose the report PDF').setInputFiles(FILE);
  await page.getByRole('button', { name: 'Check the file' }).click();
  await expect(page.getByRole('heading', { name: 'Not issued by ActEvidence' })).toBeVisible();
  await expect(page.getByText('Failed: The transaction records a different fingerprint.')).toBeVisible();
  expect(problems).toEqual([]);
});

test('never passes when the network cannot be reached', async ({ page }) => {
  await watch(page);
  await fake(page, 'down');
  await page.goto(`/verify/${ID}`);
  await page.getByLabel('Choose the report PDF').setInputFiles(FILE);
  await page.getByRole('button', { name: 'Check the file' }).click();
  await expect(page.getByRole('heading', { name: 'Could not check' })).toBeVisible();
  await expect(page.getByText('Passed:', { exact: false })).toHaveCount(0);
  await noStorage(page);
});

test('stellar.toml is served as text, for everyone, with testnet values marked', async ({ request }) => {
  const res = await request.get('/.well-known/stellar.toml');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('text/plain');
  expect(res.headers()['access-control-allow-origin']).toBe('*');
  const text = await res.text();
  expect(text).toMatch(/^# TESTNET/);
  expect(text).toContain(`ACCOUNTS = ["${v.issuer}"]`);
  expect(text).toContain(
    "# Convenience copy. The proof is the issuer account's signer history on the Stellar network.",
  );
});

test('the verify page has its own CSP: the API and Horizon, nothing else', async ({ request }) => {
  for (const path of ['/verify/', `/verify/${ID}`]) {
    const csp = (await request.get(path)).headers()['content-security-policy'] ?? '';
    const connect = csp
      .split(';')
      .find((d) => d.trim().startsWith('connect-src'))
      ?.trim();
    expect(connect, path).toBe(`connect-src 'self' ${API} ${HORIZON}`);
    expect(csp).toContain("script-src 'self';");
  }
  // Every other page keeps the base policy.
  const home = (await request.get('/')).headers()['content-security-policy'] ?? '';
  expect(home).toContain("connect-src 'self';");
});

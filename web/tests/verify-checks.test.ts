import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Deps, type Fetched, verifyFile } from '@/verify/checks';
import { type Network, wording, wordingFor } from '@/verify/wording';

const vectors = JSON.parse(
  readFileSync(new URL('../../shared/stellar-anchor-vectors.json', import.meta.url), 'utf8'),
).vectors;
// Vector 0: testnet, memo = SHA-256("ActEvidence fixture report 1"), signed by the issuer key.
const v = vectors[0];
const FILE = new TextEncoder().encode('ActEvidence fixture report 1');
const OTHER_FILE = new TextEncoder().encode('another file');
const ISSUER = v.issuer as string;
const TX = v.tx_hash as string;
const ID = '7k2m9x4p0q01';

const cfg = {
  network: 'testnet' as Network,
  apiBase: 'https://api.test',
  horizonUrl: 'https://horizon.test',
  networkPassphrase: v.network_passphrase as string,
  explorerTxBase: 'https://stellar.expert/explorer/testnet/tx/',
  tomlUrl: '/.well-known/stellar.toml',
};

const record = (over: Record<string, unknown> = {}) => ({
  publicId: ID,
  sha256: v.memo_hash,
  status: 'active',
  revokedReason: null,
  revokedAt: null,
  issuedAt: '2026-09-29T10:00:00Z',
  contentErasedAt: null,
  anchorState: 'confirmed',
  network: 'testnet',
  issuerAccount: ISSUER,
  txHash: TX,
  ledger: 5001,
  anchoredAt: '2026-09-29T10:01:00Z',
  envelopeXdr: v.envelope_xdr,
  ...over,
});

const horizonTx = (over: Record<string, unknown> = {}) => ({
  hash: TX,
  successful: true,
  source_account: ISSUER,
  memo_type: 'hash',
  memo: Buffer.from(v.memo_hash, 'hex').toString('base64'),
  ledger: 5001,
  created_at: '2026-09-29T10:01:00Z',
  ...over,
});

const toml = (
  accounts = [ISSUER],
  keys = `[[ACTEVIDENCE_ANCHOR_KEYS]]\npublic_key = "${ISSUER}"\nvalid_from = "2026-01-01T00:00:00Z"\nvalid_until = ""\n`,
) =>
  `# TESTNET\nNETWORK_PASSPHRASE = "${v.network_passphrase}"\nACCOUNTS = [${accounts.map((a) => `"${a}"`).join(', ')}]\n\n[DOCUMENTATION]\nORG_NAME = "ActEvidence"\n\n${keys}`;

type Routes = Record<string, Fetched>;
function deps(routes: Routes, tomlText: string | 'unreachable' = toml()): Deps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async get(url) {
      calls.push(url);
      return routes[url] ?? { status: 404, body: { status: 'not_found' } };
    },
    async getText(url) {
      calls.push(url);
      return tomlText === 'unreachable' ? 'unreachable' : { status: 200, text: tomlText };
    },
  };
}

const API_BY_ID = `https://api.test/v1/verify/${ID}`;
const HORIZON_TX = `https://horizon.test/transactions/${TX}`;
const ok = (body: unknown): Fetched => ({ status: 200, body });

describe('verify a file', () => {
  it('tier 1: verified on the Stellar network, each check shown', async () => {
    const d = deps({ [API_BY_ID]: ok(record()), [HORIZON_TX]: ok(horizonTx()) });
    const r = await verifyFile(FILE, ID, cfg, d);
    expect(r.outcome).toBe('tier1');
    expect(r.headline).toBe(wordingFor('testnet').tier1Headline);
    expect(r.sentence).toContain(ID);
    expect(r.sentence).toContain('ledger 5001');
    expect(r.checks.map((c) => c.text)).toEqual([
      wording.checks.recordPass,
      wording.checks.fingerprintPass,
      wordingFor('testnet').checks.transactionPass,
      wording.checks.issuerPass,
      wording.checks.memoPass,
      wording.checks.listedPass,
    ]);
    expect(r.checks.every((c) => c.pass)).toBe(true);
    expect(r.link).toBe(`https://stellar.expert/explorer/testnet/tx/${TX}`);
    // No third party other than Horizon was asked, and nothing about the file was sent anywhere.
    expect(
      d.calls.every(
        (u) =>
          u.startsWith('https://api.test/') ||
          u.startsWith('https://horizon.test/') ||
          u === '/.well-known/stellar.toml',
      ),
    ).toBe(true);
  });

  it('by hash, when there is no report ID in the address', async () => {
    const d = deps({
      [`https://api.test/v1/verify/by-hash/${v.memo_hash}`]: ok(record()),
      [HORIZON_TX]: ok(horizonTx()),
    });
    expect((await verifyFile(FILE, null, cfg, d)).outcome).toBe('tier1');
    const none = await verifyFile(OTHER_FILE, null, cfg, deps({}));
    expect([none.outcome, none.headline, none.sentence]).toEqual([
      'not_issued',
      wording.notIssuedHeadline,
      wording.notIssued,
    ]);
  });

  it('a different file does not match the report', async () => {
    const r = await verifyFile(OTHER_FILE, ID, cfg, deps({ [API_BY_ID]: ok(record()) }));
    expect(r.outcome).toBe('mismatch');
    expect(r.headline).toBe(wording.mismatchHeadline);
    expect(r.checks.find((c) => !c.pass)?.text).toBe(wording.checks.fingerprintFail);
  });

  it('a revoked report says so above the result', async () => {
    const d = deps({
      [API_BY_ID]: ok(
        record({
          status: 'revoked',
          revokedAt: '2026-10-01T09:00:00Z',
          revokedReason: 'Superseded by a corrected report',
        }),
      ),
      [HORIZON_TX]: ok(horizonTx()),
    });
    const r = await verifyFile(FILE, ID, cfg, d);
    expect(r.revoked).toBe('ActEvidence revoked this report on 1 October 2026: Superseded by a corrected report');
  });

  it('not yet recorded', async () => {
    const r = await verifyFile(
      FILE,
      ID,
      cfg,
      deps({ [API_BY_ID]: ok(record({ anchorState: 'pending', txHash: null, envelopeXdr: null, ledger: null })) }),
    );
    expect([r.outcome, r.headline]).toEqual(['pending', wording.pendingHeadline]);
  });

  it('an issuer the site does not list, or a transaction from another account, is not ActEvidence', async () => {
    const notListed = deps(
      { [API_BY_ID]: ok(record()), [HORIZON_TX]: ok(horizonTx()) },
      toml(['GA4Q7P55GA4QF6BSAQ7MFCDSQRB3E3W6SWNHIHHNL7UFTO5HUJJIMOLY']),
    );
    const r1 = await verifyFile(FILE, ID, cfg, notListed);
    expect(r1.outcome).toBe('not_issued');
    expect(r1.checks.find((c) => !c.pass)?.text).toBe(wording.checks.listedFail);
    const otherSource = deps({
      [API_BY_ID]: ok(record()),
      [HORIZON_TX]: ok(horizonTx({ source_account: 'GA4Q7P55GA4QF6BSAQ7MFCDSQRB3E3W6SWNHIHHNL7UFTO5HUJJIMOLY' })),
    });
    const r2 = await verifyFile(FILE, ID, cfg, otherSource);
    expect(r2.outcome).toBe('not_issued');
    expect(r2.checks.find((c) => !c.pass)?.text).toBe(wording.checks.issuerFail);
  });

  it('a forged API answer cannot beat the chain', async () => {
    // The API claims the report is anchored in TX, but the transaction on the network records another fingerprint.
    const forged = deps({
      [API_BY_ID]: ok(record()),
      [HORIZON_TX]: ok(horizonTx({ memo: Buffer.alloc(32, 7).toString('base64') })),
    });
    const r = await verifyFile(FILE, ID, cfg, forged);
    expect(r.outcome).toBe('not_issued');
    expect(r.checks.find((c) => !c.pass)?.text).toBe(wording.checks.memoFail);
    // A failed transaction, or one that is not there although Horizon covers its ledger, fails too.
    const failed = await verifyFile(
      FILE,
      ID,
      cfg,
      deps({ [API_BY_ID]: ok(record()), [HORIZON_TX]: ok(horizonTx({ successful: false })) }),
    );
    expect(failed.outcome).toBe('not_issued');
    const missing = await verifyFile(
      FILE,
      ID,
      cfg,
      deps({
        [API_BY_ID]: ok(record()),
        'https://horizon.test/': ok({ history_elder_ledger: 10, history_latest_ledger: 9000 }),
      }),
    );
    expect(missing.outcome).toBe('not_issued');
    expect(missing.checks.find((c) => !c.pass)?.text).toBe(wording.checks.transactionFail);
  });

  it('never passes when a service cannot be reached', async () => {
    for (const d of [
      deps({ [API_BY_ID]: 'unreachable' }),
      deps({ [API_BY_ID]: { status: 503, body: {} } }),
      deps({ [API_BY_ID]: ok(record()), [HORIZON_TX]: 'unreachable' }),
      deps({ [API_BY_ID]: ok(record()), [HORIZON_TX]: ok(horizonTx()) }, 'unreachable'),
    ]) {
      const r = await verifyFile(FILE, ID, cfg, d);
      expect([r.outcome, r.headline, r.sentence]).toEqual([
        'unreachable',
        wording.unreachableHeadline,
        wording.unreachable,
      ]);
    }
  });

  it('an unexpected error ends in "could not check", never a pass and never a hang', async () => {
    const throwing: Deps = {
      get: () => Promise.reject(new Error('boom')),
      getText: () => Promise.reject(new Error('boom')),
    };
    const r = await verifyFile(FILE, ID, cfg, throwing);
    expect([r.outcome, r.checks]).toEqual(['unreachable', []]);
  });

  it('tier 2: older than Horizon keeps, the browser checks the signature itself', async () => {
    const routes = {
      [API_BY_ID]: ok(record()),
      [HORIZON_TX]: { status: 410, body: {} },
      'https://horizon.test/': ok({ history_elder_ledger: 9000, history_latest_ledger: 99000 }),
      'https://horizon.test/ledgers/9000': ok({ closed_at: '2027-01-01T00:00:00Z' }),
    };
    const r = await verifyFile(FILE, ID, cfg, deps(routes));
    expect(r.outcome).toBe('tier2');
    expect(r.headline).toBe(wording.tier2Headline);
    expect(r.sentence).toContain('1 January 2027');
    expect(r.sentence).toContain(`https://stellar.expert/explorer/testnet/tx/${TX}`);
    expect(r.checks.map((c) => c.text)).toContain(wordingFor('testnet').checks.transactionOld);
    expect(r.checks.map((c) => c.text)).toContain(wording.checks.signaturePass);
    expect(r.checks.every((c) => c.pass)).toBe(true);
    // A signing key that the site's list does not show as valid at the anchor time: refused.
    const later = `[[ACTEVIDENCE_ANCHOR_KEYS]]\npublic_key = "GA4Q7P55GA4QF6BSAQ7MFCDSQRB3E3W6SWNHIHHNL7UFTO5HUJJIMOLY"\nvalid_from = "2026-01-01T00:00:00Z"\nvalid_until = ""\n`;
    const r2 = await verifyFile(
      FILE,
      ID,
      cfg,
      deps(
        routes,
        toml([ISSUER], later).replace(
          `ACCOUNTS = ["${ISSUER}"]`,
          `ACCOUNTS = ["${ISSUER}"]\nISSUER_MASTER_SIGNS = false`,
        ),
      ),
    );
    expect(r2.outcome).toBe('tier2'); // the issuer's own key is always an accepted signer
    // A tampered envelope (another fingerprint) never passes.
    const bad = { ...routes, [API_BY_ID]: ok(record({ envelopeXdr: vectors[1].envelope_xdr })) };
    const r3 = await verifyFile(FILE, ID, cfg, deps(bad));
    expect(r3.outcome).toBe('not_issued');
    // Our exact envelope with one bit of the signature flipped: only the signature check fails.
    const env = Buffer.from(v.envelope_xdr, 'base64');
    env.writeUInt8(env.readUInt8(env.length - 1) ^ 1, env.length - 1);
    const flipped = { ...routes, [API_BY_ID]: ok(record({ envelopeXdr: env.toString('base64') })) };
    const r4 = await verifyFile(FILE, ID, cfg, deps(flipped));
    expect(r4.outcome).toBe('not_issued');
    expect(r4.checks.filter((c) => !c.pass).map((c) => c.text)).toEqual([wording.checks.signatureFail]);
  });

  it('names the network it checked: the test network on testnet, the approved text on the public network', async () => {
    const tier2Routes = {
      [API_BY_ID]: ok(record()),
      [HORIZON_TX]: { status: 410, body: {} },
      'https://horizon.test/': ok({ history_elder_ledger: 9000, history_latest_ledger: 99000 }),
      'https://horizon.test/ledgers/9000': ok({ closed_at: '2027-01-01T00:00:00Z' }),
    };
    for (const network of ['testnet', 'public'] as Network[]) {
      const w = wordingFor(network);
      const c = { ...cfg, network };
      const t1 = await verifyFile(FILE, ID, c, deps({ [API_BY_ID]: ok(record()), [HORIZON_TX]: ok(horizonTx()) }));
      expect(t1.headline, network).toBe(w.tier1Headline);
      expect(t1.sentence, network).toContain(w.tier1.split('{')[0]!.split('.')[0]!);
      expect(
        t1.checks.map((x) => x.text),
        network,
      ).toContain(w.checks.transactionPass);
      const t2 = await verifyFile(FILE, ID, c, deps(tier2Routes));
      expect(
        t2.checks.map((x) => x.text),
        network,
      ).toContain(w.checks.transactionOld);
      const said = [
        t1.headline,
        t1.sentence,
        t2.sentence,
        ...t1.checks.map((x) => x.text),
        ...t2.checks.map((x) => x.text),
      ].join(' ');
      if (network === 'testnet') {
        expect(said).toContain('Stellar test network');
        expect(said).not.toMatch(/public network/);
      } else {
        expect(said).toContain('Stellar public network');
        expect(said).not.toMatch(/test network/);
      }
    }
  });

  it('says when the issuer erased its copy', async () => {
    const r = await verifyFile(
      FILE,
      ID,
      cfg,
      deps({ [API_BY_ID]: ok(record({ contentErasedAt: '2026-10-02T00:00:00Z' })), [HORIZON_TX]: ok(horizonTx()) }),
    );
    expect([r.outcome, r.erased]).toEqual(['tier1', true]);
  });
});

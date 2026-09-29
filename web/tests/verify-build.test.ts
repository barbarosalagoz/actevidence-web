import { describe, expect, it } from 'vitest';
import { keysValidAt, parseToml } from '@/verify/toml';
import { REWRITE, stellarToml, verifyCsp, verifyHeaders } from '../scripts/verify-build.mjs';
import { parseCsp } from '../scripts/csp.mjs';

const ISSUER = 'GB5F4MP7IGKHUMEQEFV3VSF3DGSDK4GL5UT62POSVVQVKAIJ62FHQH3U';
const KEY = 'GA4Q7P55GA4QF6BSAQ7MFCDSQRB3E3W6SWNHIHHNL7UFTO5HUJJIMOLY';
const BASE =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; object-src 'none'";

describe('stellar.toml', () => {
  const keys = [
    {
      public_key: KEY,
      valid_from: '2026-10-01T12:00:00Z',
      valid_until: '',
      added_ledger: 123,
      added_tx: 'ab'.repeat(32),
    },
  ];
  const toml = stellarToml({ network: 'testnet', issuer: ISSUER, anchorKeys: keys });

  it('publishes testnet values, clearly marked, and the issuer account', () => {
    expect(toml).toMatch(/^# TESTNET/m);
    expect(toml).toContain('NETWORK_PASSPHRASE = "Test SDF Network ; September 2015"');
    expect(toml).toContain('[DOCUMENTATION]');
    expect(toml).toContain('ORG_URL = "https://actevidence.tech"');
    expect(parseToml(toml).accounts).toEqual([ISSUER]);
  });

  it('labels the anchor keys as a convenience copy, not the proof', () => {
    expect(toml).toMatch(
      /# Convenience copy\. The proof is the issuer account's signer history on the Stellar network\./,
    );
    expect(parseToml(toml).anchorKeys).toEqual([{ publicKey: KEY, validFrom: '2026-10-01T12:00:00Z', validUntil: '' }]);
  });

  it('refuses mainnet and malformed keys', () => {
    expect(() => stellarToml({ network: 'mainnet', issuer: ISSUER, anchorKeys: [] })).toThrow(/owner/);
    expect(() => stellarToml({ network: 'testnet', issuer: 'not-a-key', anchorKeys: [] })).toThrow();
    expect(() =>
      stellarToml({ network: 'testnet', issuer: ISSUER, anchorKeys: [{ ...keys[0], public_key: 'S'.repeat(56) }] }),
    ).toThrow();
    expect(() =>
      stellarToml({ network: 'testnet', issuer: ISSUER, anchorKeys: [{ ...keys[0], public_key: 'G" \n[x]' }] }),
    ).toThrow();
  });
});

describe('verify page headers', () => {
  it('adds exactly the API and Horizon to connect-src, nothing else', () => {
    const csp = parseCsp(verifyCsp(BASE, 'https://api.actevidence.tech', 'https://horizon-testnet.stellar.org'));
    expect(csp.get('connect-src')).toEqual([
      "'self'",
      'https://api.actevidence.tech',
      'https://horizon-testnet.stellar.org',
    ]);
    const base = parseCsp(BASE);
    for (const [name, values] of base) if (name !== 'connect-src') expect(csp.get(name)).toEqual(values);
  });

  it('serves stellar.toml as text with CORS for everyone, and the verify page with its own CSP', () => {
    const h = verifyHeaders('POLICY');
    expect(h).toContain(
      '/.well-known/stellar.toml\n  Content-Type: text/plain; charset=utf-8\n  Access-Control-Allow-Origin: *',
    );
    for (const path of ['/verify/', '/verify/*'])
      expect(h).toContain(`${path}\n  ! Content-Security-Policy\n  Content-Security-Policy: POLICY`);
  });

  it('rewrites /verify/<id> to the page', () => {
    expect(REWRITE).toBe('/verify/* /verify/ 200');
  });
});

describe('anchor key validity', () => {
  const k = (validFrom: string, validUntil: string) => ({ publicKey: validFrom, validFrom, validUntil });
  it('a key signs from valid_from, up to (not including) valid_until; empty means still in use', () => {
    const keys = [k('2026-01-01T00:00:00Z', '2026-06-01T00:00:00Z'), k('2026-06-01T00:00:00Z', '')];
    expect(keysValidAt(keys, '2025-12-31T23:59:59Z')).toEqual([]);
    expect(keysValidAt(keys, '2026-01-01T00:00:00Z')).toEqual(['2026-01-01T00:00:00Z']);
    expect(keysValidAt(keys, '2026-05-31T23:59:59Z')).toEqual(['2026-01-01T00:00:00Z']);
    expect(keysValidAt(keys, '2026-06-01T00:00:00Z')).toEqual(['2026-06-01T00:00:00Z']);
    expect(keysValidAt(keys, '2030-01-01T00:00:00Z')).toEqual(['2026-06-01T00:00:00Z']);
  });
});

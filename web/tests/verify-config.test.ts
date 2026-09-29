import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { verifyConfig } from '@/verify/config';

describe('verify config', () => {
  it('testnet only, with the testnet defaults', () => {
    expect(verifyConfig({ PUBLIC_ENV__API_BASE: 'https://api.example.test/' })).toMatchObject({
      apiBase: 'https://api.example.test',
      horizonUrl: 'https://horizon-testnet.stellar.org',
      explorerTxBase: 'https://stellar.expert/explorer/testnet/tx/',
    });
    expect(() => verifyConfig({ PUBLIC_ENV__STELLAR_NETWORK: 'public' })).toThrow(/testnet/);
  });

  it('the page reads each setting by name (the build replaces only named reads of import.meta.env)', () => {
    const src = [readFileSync('src/verify/config.ts', 'utf8'), readFileSync('pages/verify/+Page.tsx', 'utf8')].join(
      '\n',
    );
    expect(src).not.toMatch(/import\.meta\.env(?!\.)/);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allWording, type Network, wording, wordingFor } from '@/verify/wording';
import {
  approvedText,
  bannedPhrases,
  findBanned,
  normalize,
  readDoc,
  stringLiterals,
  visibleText,
} from '../scripts/verify-text.mjs';

const doc = readDoc();

describe('verify page wording', () => {
  it('uses only sentences approved in docs/VERIFIED.md', () => {
    const approved = approvedText(doc);
    const missing = allWording().filter((w) => !approved.includes(normalize(w)));
    expect(missing).toEqual([]);
  });

  it('uses no banned phrase', () => {
    const banned = bannedPhrases(doc);
    expect(banned).toContain('tamper-proof');
    expect(banned).toContain('stellar development foundation');
    expect(allWording().flatMap((w) => findBanned(w, banned))).toEqual([]);
  });

  it('on the test network, every sentence that names the network says "Stellar test network"', () => {
    const names = /Stellar (public )?network|public network/;
    const flat = (w: object, prefix = ''): [string, string][] =>
      Object.entries(w).flatMap(([k, v]) =>
        typeof v === 'string' ? [[prefix + k, v] as [string, string]] : flat(v as object, `${prefix}${k}.`),
      );
    const pub = new Map(flat(wordingFor('public')));
    const test = new Map(flat(wordingFor('testnet')));
    expect([...pub.keys()]).toEqual([...test.keys()]);
    const naming = [...pub].filter(([, v]) => names.test(v)).map(([k]) => k);
    expect(naming.length).toBeGreaterThanOrEqual(5);
    for (const [k, v] of pub) {
      const t = test.get(k)!;
      if (naming.includes(k)) {
        expect(t, k).toContain('Stellar test network');
        expect(t, k).not.toMatch(/public network/);
      } else if (k !== 'testnet') {
        expect(t, k).toBe(v); // nothing else changes
      }
    }
    // The public network keeps the approved text, which never mentions the test network.
    expect(pub).toEqual(new Map(flat(wording)));
    expect([...pub].filter(([k, v]) => k !== 'testnet' && /test network/.test(v))).toEqual([]);
  });

  it('both variants are approved word for word and free of banned phrases', () => {
    const approved = approvedText(doc);
    const banned = bannedPhrases(doc);
    for (const n of ['public', 'testnet'] as Network[]) {
      const all = allWording(wordingFor(n));
      expect(
        all.filter((w) => !approved.includes(normalize(w))),
        n,
      ).toEqual([]);
      expect(
        all.flatMap((w) => findBanned(w, banned)),
        n,
      ).toEqual([]);
    }
  });

  it('the scanner finds banned phrases and ignores code identifiers', () => {
    const banned = bannedPhrases(doc);
    expect(findBanned('Blockchain-certified evidence', banned)).toContain('blockchain-certified');
    expect(findBanned('A permanent record', banned)).toEqual(['permanent']);
    expect(findBanned('Verified on the blockchain.', banned)).toEqual([
      'verified on the blockchain',
      'on the blockchain',
    ]);
    // Whole words only: "certifies" is not "certified"; code is scanned only in string literals.
    expect(findBanned('it certifies nothing', banned)).toEqual([]);
    const js = 'const d = await crypto.subtle.digest("SHA-256", x); const s = "Not crypto";';
    expect(stringLiterals(js).flatMap((s: string) => findBanned(s, banned))).toEqual(['crypto']);
    expect(findBanned(visibleText('<p>ok</p><script>"web3"</script>'), banned)).toEqual([]);
  });
});

describe('verify page source', () => {
  it('has no hard-coded text: every word comes from the wording module', () => {
    const src = readFileSync(new URL('../pages/verify/+Page.tsx', import.meta.url), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    // JSX text between a tag and the next tag on the same line, other than punctuation and whitespace.
    const jsxText = [...src.matchAll(/>([^<>{}\n]*)</g)].map((m) => m[1]!.trim()).filter((t) => /[A-Za-z]/.test(t));
    expect(jsxText).toEqual([]);
  });
});

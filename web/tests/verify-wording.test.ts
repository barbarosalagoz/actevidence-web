import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allWording } from '@/verify/wording';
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

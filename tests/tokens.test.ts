// Checks every text/background pair used by the design system against WCAG 2.2 AA.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/styles/global.css', import.meta.url), 'utf8');
const token = (name: string) => {
  const m = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`token --${name} not found`);
  return m[1]!;
};

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const TEXT_PAIRS: [string, string][] = [
  ['ink', 'paper'],
  ['ink', 'white'],
  ['muted', 'paper'],
  ['muted', 'white'],
  ['accent', 'paper'],
  ['accent', 'white'],
  ['white', 'accent'], // primary button
  ['paper', 'ink'],
  ['accent-on-dark', 'ink'],
  ['ink', 'accent-on-dark'], // primary button on dark
  ['missing-fg', 'missing-bg'],
  ['review-fg', 'review-bg'],
  ['done-fg', 'done-bg'],
  ['ink', 'done-bg'], // selected topic option
];

describe('design token contrast (WCAG AA)', () => {
  it.each(TEXT_PAIRS)('%s on %s ≥ 4.5:1', (fg, bg) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });
  it('form control borders and focus rings reach 3:1 (WCAG 1.4.11)', () => {
    for (const bg of ['paper', 'white']) {
      expect(contrast(token('muted'), token(bg))).toBeGreaterThanOrEqual(3);
      expect(contrast(token('accent'), token(bg))).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(token('accent-on-dark'), token('ink'))).toBeGreaterThanOrEqual(3);
  });
});

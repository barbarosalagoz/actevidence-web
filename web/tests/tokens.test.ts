// Checks every text/background pair used by the design system against WCAG 2.2 AA, in both colour schemes:
// the light tokens on :root and the dark block under @media (prefers-color-scheme: dark).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/styles/global.css', import.meta.url), 'utf8');
const darkStart = css.indexOf('@media (prefers-color-scheme: dark)');
if (darkStart < 0) throw new Error('no dark scheme block in global.css');
const SCHEMES = {
  light: css.slice(0, darkStart),
  dark: css.slice(darkStart, css.indexOf('\n}\n', darkStart) + 3),
} as const;
type Scheme = keyof typeof SCHEMES;

const token = (scheme: Scheme, name: string) => {
  const m = SCHEMES[scheme].match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`token --${name} not found in the ${scheme} scheme`);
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

/** Every token that gets a colour in the light scheme must get one in the dark scheme too. */
const COLOUR_TOKENS = [
  'ink',
  'paper',
  'white',
  'line',
  'muted',
  'accent',
  'on-accent',
  'accent-on-dark',
  'inverse-bg',
  'inverse-fg',
  'missing-bg',
  'missing-fg',
  'review-bg',
  'review-fg',
  'done-bg',
  'done-fg',
];

const TEXT_PAIRS: [string, string][] = [
  ['ink', 'paper'],
  ['ink', 'white'],
  ['muted', 'paper'],
  ['muted', 'white'],
  ['accent', 'paper'],
  ['accent', 'white'],
  ['on-accent', 'accent'], // primary button
  ['paper', 'ink'], // button hover, open mobile menu, skip link
  ['inverse-fg', 'inverse-bg'], // footer and ink sections
  ['accent-on-dark', 'inverse-bg'], // links and eyebrows on them
  ['inverse-bg', 'accent-on-dark'], // primary button on them
  ['missing-fg', 'missing-bg'],
  ['missing-fg', 'paper'],
  ['missing-fg', 'white'], // field errors on the form card
  ['review-fg', 'review-bg'],
  ['done-fg', 'done-bg'],
  ['ink', 'done-bg'], // selected topic option
];

describe.each(Object.keys(SCHEMES) as Scheme[])('%s scheme', (scheme) => {
  it('defines every colour token', () => {
    for (const name of COLOUR_TOKENS) expect(token(scheme, name)).toMatch(/^#[0-9a-fA-F]{6}$/);
  });
  it.each(TEXT_PAIRS)('%s on %s ≥ 4.5:1 (WCAG AA)', (fg, bg) => {
    expect(contrast(token(scheme, fg), token(scheme, bg))).toBeGreaterThanOrEqual(4.5);
  });
  it('form control borders, focus rings and pill borders reach 3:1 (WCAG 1.4.11)', () => {
    for (const bg of ['paper', 'white']) {
      expect(contrast(token(scheme, 'muted'), token(scheme, bg))).toBeGreaterThanOrEqual(3);
      expect(contrast(token(scheme, 'accent'), token(scheme, bg))).toBeGreaterThanOrEqual(3);
      expect(contrast(token(scheme, 'missing-fg'), token(scheme, bg))).toBeGreaterThanOrEqual(3);
      expect(contrast(token(scheme, 'review-fg'), token(scheme, bg))).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(token(scheme, 'accent-on-dark'), token(scheme, 'inverse-bg'))).toBeGreaterThanOrEqual(3);
  });
});

it('the dark scheme is the brand ink on the page and the mint accent, and sets color-scheme: dark', () => {
  expect(token('dark', 'paper')).toBe('#0e1726');
  expect(token('dark', 'accent')).toBe('#34d399');
  expect(SCHEMES.dark).toContain('color-scheme: dark');
  expect(SCHEMES.light).toContain('color-scheme: light');
});

// The official marks in ../brand/ must be used exactly: copied byte-for-byte, embedded unchanged in the
// lockups, and rendered unchanged for the favicon set and the OG image.
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { OG, markInner } from '../scripts/brand-geometry.mjs';

const read = (p: string) => readFileSync(new URL(p, import.meta.url));
const official = {
  mark: read('../../brand/actevidence-mark.svg'),
  onDark: read('../../brand/actevidence-mark-on-dark.svg'),
  favicon: read('../../brand/actevidence-favicon.svg'),
};

async function raw(input: Buffer, size: number, background?: string) {
  let img = sharp(input, { density: Math.ceil((72 * size) / 64) * 2 }).resize(size, size);
  if (background) img = img.flatten({ background });
  return img.raw().ensureAlpha().toBuffer();
}

function meanAbsDiff(a: Buffer, b: Buffer) {
  expect(a.length).toBe(b.length);
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i]! - b[i]!);
  return sum / a.length;
}

describe('official marks', () => {
  it('are served byte-identical', () => {
    expect(read('../public/brand/actevidence-mark.svg').equals(official.mark)).toBe(true);
    expect(read('../public/brand/actevidence-mark-on-dark.svg').equals(official.onDark)).toBe(true);
    expect(read('../public/brand/actevidence-favicon.svg').equals(official.favicon)).toBe(true);
    expect(read('../public/favicon.svg').equals(official.favicon)).toBe(true);
  });

  it('are embedded unchanged in the lockups', () => {
    expect(read('../public/brand/actevidence-lockup-light.svg').toString()).toContain(markInner(official.mark));
    expect(read('../public/brand/actevidence-lockup-dark.svg').toString()).toContain(markInner(official.onDark));
  });

  it('lockups have no font dependency', () => {
    for (const f of ['light', 'dark']) {
      const svg = read(`../public/brand/actevidence-lockup-${f}.svg`).toString();
      expect(svg).not.toMatch(/<text|font-family|@font-face/);
    }
  });

  it('favicon.ico contains the official favicon rendered at 16 and 32 px', async () => {
    const ico = read('../public/favicon.ico');
    expect(ico.readUInt16LE(4)).toBe(2);
    for (let i = 0; i < 2; i++) {
      const size = ico.readUInt8(6 + i * 16);
      const len = ico.readUInt32LE(6 + i * 16 + 8);
      const off = ico.readUInt32LE(6 + i * 16 + 12);
      const png = ico.subarray(off, off + len);
      const got = await sharp(png).raw().ensureAlpha().toBuffer();
      expect(meanAbsDiff(got, await raw(official.favicon, size))).toBeLessThan(1);
    }
  });

  it('the OG image shows the official mark at its recorded position', async () => {
    const og = read('../public/og/actevidence-og.png');
    const { x, y, size } = OG.mark;
    const crop = await sharp(og).extract({ left: x, top: y, width: size, height: size }).raw().ensureAlpha().toBuffer();
    expect(meanAbsDiff(crop, await raw(official.mark, size, '#F5F3EC'))).toBeLessThan(2);
  });

  // Base64 hides text from the repository-wide name guard, so decode the C2PA manifests here.
  it('carry no reference to any previous brand in their metadata', () => {
    for (const buf of Object.values(official)) {
      const b64 = buf.toString().match(/<c2pa:manifest>([^<]*)</)?.[1] ?? '';
      const decoded = Buffer.from(b64, 'base64').toString('latin1').toLowerCase();
      expect(decoded).toContain('c2pa');
      expect(decoded).not.toMatch(/cy[n]ify/);
    }
  });
});

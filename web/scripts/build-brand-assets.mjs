// Builds every brand asset from the official marks in ../brand/. The marks are never redrawn:
// they are copied byte-for-byte, embedded element-for-element in the lockups, and rendered
// as-is for favicons and the OG image. Run with `npm run brand`; outputs are committed.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';
import sharp from 'sharp';
import { OG, markInner } from './brand-geometry.mjs';

const brandDir = new URL('../../brand/', import.meta.url);
const out = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));

const C = { ink: '#0E1726', paper: '#F5F3EC', line: '#DAD6CA', muted: '#3B4658', accent: '#0F7B5F', mint: '#34D399' };

const official = {
  mark: await readFile(new URL('actevidence-mark.svg', brandDir)),
  onDark: await readFile(new URL('actevidence-mark-on-dark.svg', brandDir)),
  favicon: await readFile(new URL('actevidence-favicon.svg', brandDir)),
};

async function loadFont(file) {
  const buf = await readFile(new URL(`./brand/${file}`, import.meta.url));
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}
const plex = await loadFont('ibm-plex-sans-latin-600-normal.woff');
const newsreader = await loadFont('newsreader-latin-600-normal.woff');

// opentype.js 2.0's toPathData() can emit NaN, so serialise path commands directly.
const n = (v) => Number(v.toFixed(2));
function pathData(path) {
  return path.commands
    .map((c) => {
      if (c.type === 'M' || c.type === 'L') return `${c.type}${n(c.x)} ${n(c.y)}`;
      if (c.type === 'Q') return `Q${n(c.x1)} ${n(c.y1)} ${n(c.x)} ${n(c.y)}`;
      if (c.type === 'C') return `C${n(c.x1)} ${n(c.y1)} ${n(c.x2)} ${n(c.y2)} ${n(c.x)} ${n(c.y)}`;
      return 'Z';
    })
    .join('');
}

function text(font, value, x, y, size, fill, letterSpacingEm = 0) {
  const d = pathData(font.getPath(value, x, y, size, { letterSpacing: letterSpacingEm }));
  if (d.includes('NaN')) throw new Error(`Bad outline for "${value}"`);
  return {
    svg: `<path d="${d}" fill="${fill}"/>`,
    width: font.getAdvanceWidth(value, size, { letterSpacing: letterSpacingEm }),
  };
}

/** Wordmark: IBM Plex Sans 600, letter-spacing -0.5px at the rendered size. */
function wordmark(x, baseline, size, theme) {
  const spacing = -0.5 / size;
  const act = text(plex, 'Act', x, baseline, size, theme === 'light' ? C.ink : C.paper, spacing);
  const ev = text(plex, 'Evidence', x + act.width, baseline, size, theme === 'light' ? C.accent : C.mint, spacing);
  return { svg: act.svg + ev.svg, width: act.width + ev.width };
}

/** Horizontal lockup: official mark (64×64, embedded unchanged) + 16px gap + outlined wordmark. */
function lockup(theme) {
  const size = 36;
  const capHeight = (plex.tables.os2.sCapHeight / plex.unitsPerEm) * size;
  const word = wordmark(80, 32 + capHeight / 2, size, theme);
  const width = Math.ceil(80 + word.width + 2);
  const mark = markInner(theme === 'light' ? official.mark : official.onDark);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 64" width="${width}" height="64" role="img" aria-label="ActEvidence"><svg x="0" y="0" width="64" height="64" viewBox="0 0 64 64">${mark}</svg>${word.svg}</svg>\n`;
}

function ogBackground() {
  const { width: W, height: H, pad } = OG;
  const size = 34;
  const capHeight = (plex.tables.os2.sCapHeight / plex.unitsPerEm) * size;
  const word = wordmark(OG.mark.x + OG.mark.size + 18, OG.mark.y + OG.mark.size / 2 + capHeight / 2, size, 'light');
  const h1a = text(newsreader, 'Build AI capability', pad, 330, 88, C.ink, -0.01);
  const h1b = text(newsreader, 'your teams can use.', pad, 432, 88, C.ink, -0.01);
  const sub = text(plex, 'Practical training. Responsible adoption. Evidence-based learning.', pad, 500, 28, C.muted);
  const domain = text(plex, 'actevidence.tech', pad, H - 60, 24, C.accent);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="${C.paper}"/>
<rect x="24.5" y="24.5" width="${W - 49}" height="${H - 49}" rx="20" fill="none" stroke="${C.line}"/>
${word.svg}${h1a.svg}${h1b.svg}${sub.svg}
<line x1="${pad}" y1="${H - 100}" x2="${W - pad}" y2="${H - 100}" stroke="${C.line}"/>
${domain.svg}
</svg>`;
}

/** Renders an official SVG unchanged to a square PNG. */
const render = (svg, size) =>
  sharp(svg, { density: Math.ceil((72 * size) / 64) * 2 })
    .resize(size, size)
    .png()
    .toBuffer();

function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + i * 16;
    header.writeUInt8(size, e);
    header.writeUInt8(size, e + 1);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.data)]);
}

await mkdir(out('public/brand'), { recursive: true });
await mkdir(out('public/og'), { recursive: true });

// Byte-identical copies of the official files.
await writeFile(out('public/brand/actevidence-mark.svg'), official.mark);
await writeFile(out('public/brand/actevidence-mark-on-dark.svg'), official.onDark);
await writeFile(out('public/brand/actevidence-favicon.svg'), official.favicon);
await writeFile(out('public/favicon.svg'), official.favicon);

await writeFile(out('public/brand/actevidence-lockup-light.svg'), lockup('light'));
await writeFile(out('public/brand/actevidence-lockup-dark.svg'), lockup('dark'));

await writeFile(
  out('public/favicon.ico'),
  ico([
    { size: 16, data: await render(official.favicon, 16) },
    { size: 32, data: await render(official.favicon, 32) },
  ]),
);
await writeFile(
  out('public/apple-touch-icon.png'),
  await sharp(await render(official.mark, 180))
    .flatten({ background: C.paper })
    .png()
    .toBuffer(),
);
await writeFile(out('public/icon-192.png'), await render(official.mark, 192));
await writeFile(out('public/icon-512.png'), await render(official.mark, 512));

const markPng = await render(official.mark, OG.mark.size);
await writeFile(
  out('public/og/actevidence-og.png'),
  await sharp(Buffer.from(ogBackground()))
    .composite([{ input: markPng, left: OG.mark.x, top: OG.mark.y }])
    .png({ compressionLevel: 9 })
    .toBuffer(),
);

console.log('Brand assets written from ../brand/.');

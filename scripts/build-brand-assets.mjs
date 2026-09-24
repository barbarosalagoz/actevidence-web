// Generates logo SVGs (text outlined, no font dependency), favicons and the Open Graph image.
// Run with `npm run brand` after changing the logo; outputs are committed.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';
import sharp from 'sharp';

const root = new URL('../', import.meta.url);
const out = (p) => fileURLToPath(new URL(p, root));

const C = {
  ink: '#0E1726',
  paper: '#F5F3EC',
  line: '#DAD6CA',
  muted: '#3B4658',
  accent: '#0F7B5F',
  accentOnDark: '#34D399',
};

async function loadFont(file) {
  const buf = await readFile(new URL(`./brand/${file}`, import.meta.url));
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

const plex = await loadFont('ibm-plex-sans-latin-600-normal.woff');
const newsreader = await loadFont('newsreader-latin-600-normal.woff');

/** The A-check monogram in a 64×64 box. `stroke` is 6 normally, 8 for 16/32 px favicons. */
function markShapes({ theme = 'light', stroke = 6 } = {}) {
  const square = theme === 'light' ? C.ink : C.paper;
  const letter = theme === 'light' ? C.paper : C.ink;
  const check = theme === 'light' ? C.accentOnDark : C.accent;
  const s = `fill="none" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"`;
  return [
    `<rect width="64" height="64" rx="14.08" fill="${square}"/>`,
    `<path d="M12 56L32 8l20 48" ${s} stroke="${letter}"/>`,
    `<path d="M21 38l7 7 15-16" ${s} stroke="${check}"/>`,
  ].join('');
}

function markSvg(opts) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="ActEvidence">${markShapes(opts)}</svg>\n`;
}

// opentype.js 2.0's toPathData() emits NaN for some coordinates, so serialise commands directly.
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

/** Outlined text path. `letterSpacingEm` is in em units. */
function textPath(font, text, x, y, size, fill, letterSpacingEm = 0) {
  const d = pathData(font.getPath(text, x, y, size, { letterSpacing: letterSpacingEm }));
  if (d.includes('NaN')) throw new Error(`Bad outline for "${text}"`);
  const width = font.getAdvanceWidth(text, size, { letterSpacing: letterSpacingEm });
  return { svg: `<path d="${d}" fill="${fill}"/>`, width };
}

const WORDMARK_SPACING = -0.5 / 22;

function wordmark(x, baseline, size, theme) {
  const act = textPath(plex, 'Act', x, baseline, size, theme === 'light' ? C.ink : C.paper, WORDMARK_SPACING);
  const evidence = textPath(
    plex,
    'Evidence',
    x + act.width,
    baseline,
    size,
    theme === 'light' ? C.accent : C.accentOnDark,
    WORDMARK_SPACING,
  );
  return { svg: act.svg + evidence.svg, width: act.width + evidence.width };
}

function lockupSvg(theme) {
  const size = 38;
  const capHeight = (plex.tables.os2.sCapHeight / plex.unitsPerEm) * size;
  const baseline = 32 + capHeight / 2;
  const word = wordmark(80, baseline, size, theme);
  const width = Math.ceil(80 + word.width + 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 64" role="img" aria-label="ActEvidence">${markShapes({ theme })}${word.svg}</svg>\n`;
}

function ogSvg() {
  const W = 1200;
  const H = 630;
  const pad = 88;
  const lockScale = 0.9;
  const size = 38;
  const capHeight = (plex.tables.os2.sCapHeight / plex.unitsPerEm) * size;
  const word = wordmark(80, 32 + capHeight / 2, size, 'light');
  const h1a = textPath(newsreader, 'Make AI transparency', pad, 330, 92, C.ink, -0.01);
  const h1b = textPath(newsreader, 'visible.', pad, 432, 92, C.ink, -0.01);
  const sub = textPath(
    plex,
    'Article 50 training and transparency reviews for customer-facing AI',
    pad,
    500,
    28,
    C.muted,
  );
  const domain = textPath(plex, 'actevidence.tech', pad, H - 60, 24, C.accent);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="${C.paper}"/>
<rect x="24.5" y="24.5" width="${W - 49}" height="${H - 49}" rx="20" fill="none" stroke="${C.line}"/>
<g transform="translate(${pad} ${pad - 8}) scale(${lockScale})">${markShapes({ theme: 'light' })}${word.svg}</g>
${h1a.svg}${h1b.svg}${sub.svg}
<line x1="${pad}" y1="${H - 100}" x2="${W - pad}" y2="${H - 100}" stroke="${C.line}"/>
${domain.svg}
</svg>`;
}

/** Minimal ICO container holding PNG images. */
function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + i * 16;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.data)]);
}

const png = (svg, size) =>
  sharp(Buffer.from(svg), { density: 72 * (size / 64) * 4 })
    .resize(size, size)
    .png()
    .toBuffer();

await mkdir(out('public/brand'), { recursive: true });
await mkdir(out('public/og'), { recursive: true });

const files = {
  'public/brand/actevidence-mark.svg': markSvg({ theme: 'light' }),
  'public/brand/actevidence-mark-dark.svg': markSvg({ theme: 'dark' }),
  'public/brand/actevidence-lockup-light.svg': lockupSvg('light'),
  'public/brand/actevidence-lockup-dark.svg': lockupSvg('dark'),
  'public/favicon.svg': markSvg({ theme: 'light', stroke: 8 }),
};
for (const [path, content] of Object.entries(files)) await writeFile(out(path), content);

const small = markSvg({ theme: 'light', stroke: 8 });
const regular = markSvg({ theme: 'light' });
await writeFile(
  out('public/favicon.ico'),
  ico([
    { size: 16, data: await png(small, 16) },
    { size: 32, data: await png(small, 32) },
  ]),
);
// iOS fills transparent corners with black, so the touch icon is flattened onto paper.
await writeFile(
  out('public/apple-touch-icon.png'),
  await sharp(await png(regular, 180))
    .flatten({ background: C.paper })
    .png()
    .toBuffer(),
);
await writeFile(out('public/icon-192.png'), await png(regular, 192));
await writeFile(out('public/icon-512.png'), await png(regular, 512));
await writeFile(
  out('public/og/actevidence-og.png'),
  await sharp(Buffer.from(ogSvg())).png({ compressionLevel: 9 }).toBuffer(),
);

console.log('Brand assets written.');

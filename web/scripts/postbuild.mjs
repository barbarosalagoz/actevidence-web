// Runs after `vike build` on dist/client:
//  1. fails if any page needs inline code (keeps the CSP at 'self' with no hashes),
//  2. trims font preloads,
//  3. writes sitemap.xml,
//  4. placeholder guard: production builds (DEPLOY_ENV=production) fail on placeholders
//     outside the legal draft pages; other builds only warn.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditHtml, trimFontPreloads } from './html-audit.mjs';
import { fileToRoute, scanPlaceholders } from './placeholder-scan.mjs';

const SITE = 'https://actevidence.tech';
const LEGAL = ['/privacy/', '/cookies/', '/terms/'];
const NOT_IN_SITEMAP = ['/404', '/contact/thanks/'];
const root = fileURLToPath(new URL('../dist/client/', import.meta.url));

const files = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter((e) => e.isFile() && e.name.endsWith('.html'))
  .map((e) => join(e.parentPath, e.name));

const pages = [];
const cspProblems = [];
for (const file of files) {
  const route = fileToRoute(relative(root, file));
  const html = trimFontPreloads(await readFile(file, 'utf8'));
  await writeFile(file, html);
  for (const p of auditHtml(html)) cspProblems.push(`${route}: ${p}`);
  pages.push({ route, html });
}
if (cspProblems.length) {
  console.error(`CSP audit failed. Remove inline code or styles:\n  ${cspProblems.join('\n  ')}`);
  process.exit(1);
}

const urls = pages
  .map((p) => p.route)
  .filter((r) => !NOT_IN_SITEMAP.includes(r))
  .sort()
  .map((r) => `  <url><loc>${SITE}${r}</loc></url>`)
  .join('\n');
await writeFile(
  join(root, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
);

const { blocking, allowed } = scanPlaceholders(pages, LEGAL);
console.log(`postbuild: ${pages.length} pages CSP-clean; ${allowed.length} placeholder(s) on legal drafts (allowed).`);
if (blocking.length) {
  const list = blocking.map((p) => `  ${p.route}  ${p.label}`).join('\n');
  if (process.env.DEPLOY_ENV === 'production') {
    console.error(`Production build blocked. ${blocking.length} placeholder(s) outside legal pages:\n${list}`);
    process.exit(1);
  }
  console.warn(
    `WARNING: ${blocking.length} placeholder(s) outside legal pages (production builds will fail):\n${list}`,
  );
}

// Runs after `vike build` on dist/client:
//  1. fails if any page needs inline code (keeps the CSP at 'self' with no hashes),
//  2. trims font preloads,
//  3. writes sitemap.xml,
//  4. English-only check (scripts/english-only.mjs): every build fails on Turkish text outside the
//     legal-entity line, or on Türkiye references outside the privacy and legal notices,
//  5. placeholder guard: production builds (DEPLOY_ENV=production) fail while any placeholder or
//     [TO COMPLETE] marker remains, on every page including the legal drafts; other builds only warn.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAssistant } from './assistant-budget.mjs';
import { buildIndex, INDEX_PATH } from './chat-index.mjs';
import { apiOrigin, connectedCsp } from './csp.mjs';
import { checkPages, checkText } from './english-only.mjs';
import { auditHtml, trimFontPreloads } from './html-audit.mjs';
import { byOwner, fileToRoute, scanPlaceholders } from './placeholder-scan.mjs';

const SITE = 'https://actevidence.tech';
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

const language = checkPages(pages);
if (language.length) {
  console.error(`English-only check failed:\n  ${language.join('\n  ')}`);
  process.exit(1);
}
console.log(`postbuild: ${pages.length} pages English-only (legal-entity line excepted).`);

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

// The contact form and the AI assistant (which opens on any page) talk to the API and load Turnstile.
const production = process.env.DEPLOY_ENV === 'production';
const apiBase = process.env.PUBLIC_ENV__API_BASE;
if (production && !apiBase) {
  console.error(
    'Production build blocked: PUBLIC_ENV__API_BASE is not set, so the contact form would not be connected.',
  );
  process.exit(1);
}
if (apiBase) {
  const headersPath = join(root, '_headers');
  const headers = await readFile(headersPath, 'utf8');
  const base = siteWideCsp(headers);
  if (!base) {
    console.error('postbuild: could not find the site-wide Content-Security-Policy in _headers');
    process.exit(1);
  }
  const csp = connectedCsp(base, apiOrigin(apiBase, production));
  await writeFile(headersPath, headers.replace(`Content-Security-Policy: ${base}`, `Content-Security-Policy: ${csp}`));
  console.log(`postbuild: site-wide CSP allows ${new URL(apiBase).origin} and Turnstile, nothing else.`);
}

// The assistant's browser code: the loader stays tiny, and neither file may touch browser storage.
const chatDir = join(root, 'chat');
const assistant = checkAssistant({
  loader: await readFile(join(chatDir, 'loader.js'), 'utf8'),
  chat: await readFile(join(chatDir, 'chat.js'), 'utf8'),
});
if (assistant.problems.length) {
  console.error(`Assistant check failed:\n  ${assistant.problems.join('\n  ')}`);
  process.exit(1);
}
console.log(
  `postbuild: /chat/loader.js is ${assistant.loaderBytes} bytes (budget ${assistant.budget}); no storage APIs.`,
);

// The assistant's content index: the published pages as plain text, written to shared/ for the API.
const index = buildIndex(pages);
const indexProblems = index.documents.flatMap((d) => checkText(`chat index ${d.path}`, `${d.title}\n${d.text}`));
if (indexProblems.length) {
  console.error(`English-only check failed on the assistant's content index:\n  ${indexProblems.join('\n  ')}`);
  process.exit(1);
}
const indexJson = `${JSON.stringify(index, null, 2)}\n`;
const previous = await readFile(INDEX_PATH, 'utf8').catch(() => '');
if (previous !== indexJson) await writeFile(INDEX_PATH, indexJson);
console.log(
  `postbuild: assistant index ${index.documents.length} documents, ${indexJson.length} bytes${previous === indexJson ? '' : ' (updated shared/chat-index.json: commit it)'}.`,
);

const markers = scanPlaceholders(pages);
console.log(`postbuild: ${pages.length} pages CSP-clean; ${markers.length} [TO COMPLETE] marker(s).`);
if (markers.length) {
  const list = Object.entries(byOwner(markers))
    .map(([owner, ms]) => `  ${owner} (${ms.length}):\n${ms.map((m) => `    ${m.route}  ${m.label}`).join('\n')}`)
    .join('\n');
  if (production) {
    console.error(`Production build blocked. ${markers.length} [TO COMPLETE] marker(s) remain:\n${list}`);
    process.exit(1);
  }
  console.warn(`WARNING: ${markers.length} [TO COMPLETE] marker(s) (production builds will fail):\n${list}`);
}

/** The Content-Security-Policy of the site-wide "/*" block in _headers. A line-by-line walk, linear in
 * the file's size (a regular expression with nested quantifiers could backtrack badly). */
function siteWideCsp(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line === '/*');
  if (start < 0) return undefined;
  for (const line of lines.slice(start + 1)) {
    if (!/^[ \t]/.test(line)) return undefined; // the block ended
    const trimmed = line.trim();
    if (trimmed.startsWith('Content-Security-Policy: ')) return trimmed.slice('Content-Security-Policy: '.length);
  }
  return undefined;
}

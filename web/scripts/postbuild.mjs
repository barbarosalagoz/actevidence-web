// Runs after `vike build` on dist/client:
//  1. fails if any page needs inline code (keeps the CSP at 'self' with no hashes),
//  2. trims font preloads,
//  3. writes sitemap.xml,
//  4. placeholder guard: production builds (DEPLOY_ENV=production) fail on placeholders
//     outside the legal draft pages (only Terms, which is unlisted until reviewed); other builds only warn,
//  5. AI assistant (PUBLIC_ENV__ASSISTANT=1): /assistant/ gets the API origin and Turnstile in its CSP
//     (no other page does), /chat/* a short cache; production builds fail while the knowledge file has
//     unreviewed entries. Without the flag, no assistant page or file may exist.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readKnowledge, parseFaq, pendingReviews } from './assistant-knowledge.mjs';
import { apiOrigin, contactCsp } from './csp.mjs';
import { auditHtml, trimFontPreloads } from './html-audit.mjs';
import { fileToRoute, scanPlaceholders } from './placeholder-scan.mjs';

const SITE = 'https://actevidence.tech';
const LEGAL_DRAFTS = ['/terms/'];
const NOT_IN_SITEMAP = ['/404', '/contact/thanks/', ...LEGAL_DRAFTS];
const root = fileURLToPath(new URL('../dist/client/', import.meta.url));

// Without the assistant flag the site must have no trace of it: no page, bundle, stylesheet or route
// (scripts/assistant-pages.mjs generates its routes only with the flag).
if (process.env.PUBLIC_ENV__ASSISTANT !== '1') {
  const traces = [];
  for (const e of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const path = relative(root, join(e.parentPath, e.name));
    if (/assistant|^chat\//i.test(path)) traces.push(path);
    else if (/\.(js|css|json)$/.test(e.name)) {
      const text = await readFile(join(e.parentPath, e.name), 'utf8');
      if (/pages\/assistant|ae-chat|\/chat\/start\.js/.test(text)) traces.push(`${path} (content)`);
    }
  }
  if (traces.length) {
    console.error(`postbuild: assistant files in a build without PUBLIC_ENV__ASSISTANT=1:\n  ${traces.join('\n  ')}`);
    process.exit(1);
  }
}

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

// With the form (PUBLIC_ENV__CONTACT_FORM=1) the contact page talks to the API and may load Turnstile;
// every other page, and /contact/ without the form, keeps the base policy.
const production = process.env.DEPLOY_ENV === 'production';
const formEnabled = process.env.PUBLIC_ENV__CONTACT_FORM === '1';
const apiBase = process.env.PUBLIC_ENV__API_BASE;
if (production && formEnabled && !apiBase) {
  console.error(
    'Production build blocked: PUBLIC_ENV__API_BASE is not set, so the contact form would not be connected.',
  );
  process.exit(1);
}
const assistantEnabled = process.env.PUBLIC_ENV__ASSISTANT === '1';
const assistantRoutes = pages.map((p) => p.route).filter((r) => r.startsWith('/assistant/'));
if (!assistantEnabled && assistantRoutes.length) {
  console.error(`postbuild: assistant pages built without PUBLIC_ENV__ASSISTANT=1: ${assistantRoutes.join(', ')}`);
  process.exit(1);
}
if (assistantEnabled) {
  if (production && !apiBase) {
    console.error('Production build blocked: PUBLIC_ENV__ASSISTANT=1 needs PUBLIC_ENV__API_BASE.');
    process.exit(1);
  }
  const pending = pendingReviews(parseFaq(await readKnowledge()));
  if (pending.length) {
    const list = pending.map((p) => `  ${p}`).join('\n');
    if (production) {
      console.error(`Production build blocked. The assistant's knowledge file needs review:\n${list}`);
      process.exit(1);
    }
    console.warn(
      `WARNING: ${pending.length} knowledge-file entries need review (production builds will fail):\n${list}`,
    );
  }
}

// Page-specific CSPs: the connected form on /contact/, the assistant on /assistant/. Each adds only the
// API origin and Turnstile, and only on that page.
const pageCsps = [
  formEnabled && apiBase && { path: '/contact/', why: 'the connected form' },
  assistantEnabled && apiBase && { path: '/assistant/', why: 'the AI assistant' },
].filter(Boolean);
if (pageCsps.length || assistantEnabled) {
  const headersPath = join(root, '_headers');
  let headers = (await readFile(headersPath, 'utf8')).trimEnd();
  const base = siteWideCsp(headers);
  if (!base) {
    console.error('postbuild: could not find the site-wide Content-Security-Policy in _headers');
    process.exit(1);
  }
  for (const { path, why } of pageCsps) {
    const csp = contactCsp(base, apiOrigin(apiBase, production));
    headers += `\n\n# Generated by scripts/postbuild.mjs for ${why}.\n${path}\n  ! Content-Security-Policy\n  Content-Security-Policy: ${csp}`;
    console.log(`postbuild: ${path} CSP allows ${new URL(apiBase).origin} and Turnstile.`);
  }
  if (assistantEnabled) {
    // Fixed file names (pages reference /chat/start.js): a short cache, so a fix reaches visitors soon.
    headers +=
      "\n\n# Generated by scripts/postbuild.mjs: the assistant's scripts.\n/chat/*\n  Cache-Control: public, max-age=300";
  }
  await writeFile(headersPath, `${headers}\n`);
}

const { blocking, allowed } = scanPlaceholders(pages, LEGAL_DRAFTS);
console.log(`postbuild: ${pages.length} pages CSP-clean; ${allowed.length} placeholder(s) on legal drafts (allowed).`);
if (blocking.length) {
  const list = blocking.map((p) => `  ${p.route}  ${p.label}`).join('\n');
  if (production) {
    console.error(`Production build blocked. ${blocking.length} placeholder(s) outside legal pages:\n${list}`);
    process.exit(1);
  }
  console.warn(
    `WARNING: ${blocking.length} placeholder(s) outside legal pages (production builds will fail):\n${list}`,
  );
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

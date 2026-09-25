// CI check: the built site is English-only (Turkish text only in the legal-entity line; Türkiye
// references only in the privacy and legal notices), and so is the assistant's content index.
//   node scripts/check-english.mjs [dist/client]
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { checkPages, checkText } from './english-only.mjs';
import { INDEX_PATH } from './chat-index.mjs';
import { fileToRoute } from './placeholder-scan.mjs';

const root = process.argv[2] ?? 'dist/client';
const files = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter((e) => e.isFile() && /\.(html|xml|txt|webmanifest|json)$/.test(e.name))
  .map((e) => join(e.parentPath, e.name));
const pages = [];
for (const file of files) {
  const rel = relative(root, file);
  const route = rel.endsWith('.html') ? fileToRoute(rel) : `/${rel.split('\\').join('/')}`;
  pages.push({ route, html: await readFile(file, 'utf8') });
}
const index = JSON.parse(await readFile(INDEX_PATH, 'utf8'));
const problems = [
  ...checkPages(pages),
  ...index.documents.flatMap((d) => checkText(`shared/chat-index.json ${d.path}`, `${d.title}\n${d.text}`)),
];
if (problems.length) {
  console.error(`English-only check failed:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`English-only: ${pages.length} built files and ${index.documents.length} index documents clean.`);

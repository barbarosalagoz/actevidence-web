// Draft terms are retained as ordinary source files, not Vike + files. Fail closed if they are
// accidentally registered, copied to public/, imported into a bundle or exposed through source maps.
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const DRAFT_FILE = /(?:^|\/)(?:terms(?:\/|\.|$)|pages_terms(?:\.|$))/;
const DRAFT_ROUTE = /\/(?:pages\/)?terms(?=\/|[."'`?]|\s|$)|\bpages_terms(?:[._/]|$)/;
const DRAFT_TEXT = [
  'Draft pending legal review',
  'About these terms',
  'These terms apply to your use of actevidence.tech.',
  'Service agreement template reference and order of precedence',
  'VAT / tax treatment of prices and invoicing terms',
  'Limitation of liability wording (requires legal review)',
  'Governing law and jurisdiction',
];

/** Inspect every public file, including JSON, JS, source maps and files with unexpected extensions.
 * @param {string} root public-serving output directory
 * @returns {Promise<string[]>} exposed paths; an empty array is required for every build
 */
export async function findDraftExposure(root) {
  const problems = [];
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const path = relative(root, file).split('\\').join('/');
    const text = (await readFile(file, 'utf8')).replaceAll('\\/', '/').replaceAll('\\"', '"');
    if (DRAFT_FILE.test(path) || DRAFT_ROUTE.test(text) || DRAFT_TEXT.some((draft) => text.includes(draft))) {
      problems.push(`/${path}: unpublished draft terms artifact, route or text`);
    }
  }
  return problems;
}

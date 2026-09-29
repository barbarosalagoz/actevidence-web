// The verify page's words, checked against docs/VERIFIED.md: the approved text (the "What we can and
// cannot claim" section, including "Verify page text") and the banned phrases listed there. Used by
// tests/verify-wording.test.ts and, on the built page, by scripts/postbuild.mjs.
import { readFileSync } from 'node:fs';

export const DOC = new URL('../../docs/VERIFIED.md', import.meta.url);

/** Normalizes Markdown prose for comparison: no blockquote markers, emphasis or code ticks, one space. */
export function normalize(text) {
  return text.replace(/^> ?/gm, '').replace(/[`*]/g, '').replace(/\s+/g, ' ').trim();
}

function section(doc, heading, nextHeading) {
  const start = doc.indexOf(heading);
  if (start < 0) throw new Error(`docs/VERIFIED.md has no "${heading}" section`);
  const end = doc.indexOf(nextHeading, start + heading.length);
  return doc.slice(start, end < 0 ? undefined : end);
}

export function readDoc() {
  return readFileSync(DOC, 'utf8');
}

/** The approved words, normalized. */
export function approvedText(doc) {
  return normalize(section(doc, '## What we can and cannot claim', '\n## '));
}

/** The banned phrases (lower case), from the "Banned phrases" paragraph's code spans. */
export function bannedPhrases(doc) {
  const para = section(doc, '**Banned phrases**', '\n\n');
  const phrases = [...para.matchAll(/`([^`]+)`/g)].map((m) => m[1].replace(/\s+/g, ' ').toLowerCase());
  if (phrases.length < 5) throw new Error('docs/VERIFIED.md: the banned phrase list is missing');
  return phrases;
}

/** Banned phrases found in `text` (case insensitive, whole words where the phrase starts or ends with one). */
export function findBanned(text, phrases) {
  const hay = text.toLowerCase().replace(/\s+/g, ' ');
  return phrases.filter((p) => {
    const escaped = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(hay);
  });
}

/** The string literals in a JavaScript file (where the page's words live in its bundle). */
export function stringLiterals(js) {
  return [...js.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)].map(
    (m) => m[1] ?? m[2] ?? m[3] ?? '',
  );
}

/** The visible text of an HTML page (scripts and styles removed, tags stripped). */
export function visibleText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"');
}

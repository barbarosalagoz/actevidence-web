// Reads the assistant's knowledge file (content/assistant/knowledge.md; the API compiles the same file
// in) and reports FAQ entries that still need a review: by the owner (reviewed, reviewer, date), and by
// counsel where legal_review is "required" (legal_reviewed_on). The Rust side has the same rules
// (api/src/chat/prompt.rs); tests keep the two in step.
import { readFile } from 'node:fs/promises';

export const KNOWLEDGE_PATH = new URL('../../content/assistant/knowledge.md', import.meta.url);
const META = new Set(['id', 'reviewed', 'reviewer', 'reviewed_on', 'legal_review', 'legal_reviewed_on']);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The FAQ entries with their review metadata. */
export function parseFaq(md) {
  const body = md.replace(/^[\s\S]*?<!--[\s\S]*?-->\n*/, '');
  const lines = body.split('\n');
  const start = lines.findIndex((l) => l.trim() === '## FAQ');
  if (start < 0) return [];
  const entries = [];
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('## ')) break;
    if (line.startsWith('### ')) {
      entries.push({ question: line.slice(4).trim(), meta: {} });
      continue;
    }
    const m = /^- ([a-z_]+):(.*)$/.exec(line);
    if (m && META.has(m[1]) && entries.length) entries[entries.length - 1].meta[m[1]] = m[2].trim();
  }
  return entries.map(({ question, meta }) => ({
    question,
    id: meta.id ?? '',
    reviewed: meta.reviewed === 'true',
    reviewer: meta.reviewer ?? '',
    reviewedOn: meta.reviewed_on ?? '',
    legalReviewRequired: (meta.legal_review ?? 'required') !== 'not required',
    legalReviewedOn: meta.legal_reviewed_on ?? '',
  }));
}

export function isCleared(e) {
  return (
    e.reviewed &&
    e.reviewer !== '' &&
    DATE.test(e.reviewedOn) &&
    (!e.legalReviewRequired || DATE.test(e.legalReviewedOn))
  );
}

/** What each uncleared entry still needs, e.g. "pricing: owner review". */
export function pendingReviews(entries) {
  return entries
    .filter((e) => !isCleared(e))
    .map((e) => {
      const owner = e.reviewed && e.reviewer && DATE.test(e.reviewedOn);
      const counsel = !e.legalReviewRequired || DATE.test(e.legalReviewedOn);
      const needs = [!owner && 'owner review', !counsel && 'legal review (Av. Elif Özel Yücetürk)'].filter(Boolean);
      return `${e.id || e.question}: ${needs.join(', ')}`;
    });
}

export async function readKnowledge() {
  return readFile(KNOWLEDGE_PATH, 'utf8');
}

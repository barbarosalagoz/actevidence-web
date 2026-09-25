// The AI assistant's content index: the site's published pages as plain text, built from the prerendered
// HTML and written to shared/chat-index.json, which the API compiles in (api/src/chat/prompt.rs). No
// vector database: the site is small enough to send whole, from the prompt cache.
//
// Included: marketing pages, resources articles, the sample report and "How our assistant works".
// Excluded: legal drafts (not final, and not for the assistant to paraphrase), the assistant's own page,
// the form confirmation and the 404 page. Unfinished placeholders are removed.
import { fileURLToPath } from 'node:url';

export const INDEX_PATH = fileURLToPath(new URL('../../shared/chat-index.json', import.meta.url));

const EXCLUDED = new Set(['/privacy/', '/cookies/', '/terms/', '/legal/', '/assistant/', '/contact/thanks/', '/404']);

export function included(route) {
  return !EXCLUDED.has(route);
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#x27': "'" };

function decode(text) {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Removes every element carrying `attr`, with its content (nesting-aware for the same tag). */
function removeElements(html, attr) {
  let out = html;
  for (;;) {
    const open = new RegExp(`<(\\w+)\\b[^>]*\\b${attr}\\b[^>]*>`, 'i').exec(out);
    if (!open) return out;
    const tag = open[1];
    const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
    re.lastIndex = open.index + open[0].length;
    let depth = 1;
    let end = out.length;
    for (let m; (m = re.exec(out));) {
      depth += m[1] ? -1 : 1;
      if (depth === 0) {
        end = m.index + m[0].length;
        break;
      }
    }
    out = out.slice(0, open.index) + out.slice(end);
  }
}

/** The main content of a built page as plain text, with light structure (headings, list items). */
export function extractText(html) {
  const main = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html)?.[1] ?? '';
  let text = removeElements(main, 'data-placeholder');
  text = text
    .replace(/<(script|style|svg|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<h[1-3]\b[^>]*>/gi, '\n\n## ')
    .replace(/<h[4-6]\b[^>]*>/gi, '\n\n### ')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<(td|th)\b[^>]*>/gi, ' | ')
    .replace(/<\/(p|div|section|article|header|footer|ul|ol|table|tr|h[1-6]|dl|dt|dd|blockquote|figure|aside)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decode(text)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line, i, lines) => line !== '' || (i > 0 && lines[i - 1] !== ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^-\n+#{2,3} /gm, '- ')
    .trim();
}

function titleOf(html) {
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1];
  return decode((h1 ?? '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * @param {{ route: string, html: string }[]} pages built pages
 * @returns {{ documents: { path: string, title: string, text: string }[] }}
 */
export function buildIndex(pages) {
  const documents = pages
    .filter((p) => included(p.route))
    .map((p) => ({ path: p.route, title: titleOf(p.html), text: extractText(p.html) }))
    .filter((d) => d.text)
    .sort((a, b) => a.path.localeCompare(b.path));
  return { documents };
}

// English-only check for the built site (and the assistant's content index). The site is English-only and
// EU-facing. Two rules:
//  1. No Turkish-language text anywhere, except the controller's legal-entity line, which is rendered by
//     <LegalEntityLine> inside an element carrying `data-legal-entity`.
//  2. No references to Türkiye or Turkish outside the pages where the law needs them (the privacy notice
//     and the legal notice): no Turkish-market messaging, no Turkish locale.
// Kept free of framework imports so it is unit-testable.

/** Letters that occur in Turkish but in no other language this site uses (English, French, German...). */
const TURKISH_LETTERS = /[ğĞıİşŞ]/u;

/** Common Turkish words without those letters, so short Turkish text without them is caught too. */
const TURKISH_WORDS = [
  'için',
  'olarak',
  'veya',
  'gibi',
  'hakkında',
  'iletişim',
  'gizlilik',
  'merhaba',
  'lütfen',
  'hizmetler',
  'sayfa',
  'ücretsiz',
  'bilgi',
  'nedir',
  'nasıl',
  'değil',
];

/** Mentions allowed only where the law requires them. */
const REFERENCES = /\b(?:Turkish|Turkey|KVKK|Ankara|Istanbul)\b|Türkiye|Türkçe|İstanbul/u;
/** A Turkish locale anywhere is a failure. */
const LOCALE = /\b(?:hreflang|lang)="tr(?:-TR)?"|\/tr\//u;

export const REFERENCE_ROUTES = ['/privacy/', '/legal/'];

/** Removes the legal-entity line (the only allowed Turkish text) from built HTML. */
export function stripLegalEntity(html) {
  return html.replace(/<(span|p|div)\b[^>]*\bdata-legal-entity="[^"]*"[^>]*>[^<]*<\/\1>/gu, '');
}

/** Visible text and attribute values: tags are dropped, attribute values are kept (titles, alt, meta). */
function textOf(html) {
  const attrs = [...html.matchAll(/\s(?:content|alt|title|aria-label|placeholder)="([^"]*)"/gu)].map((m) => m[1]);
  return `${html.replace(/<[^>]+>/gu, ' ')} ${attrs.join(' ')}`;
}

function turkishWord(text) {
  for (const word of TURKISH_WORDS) {
    if (new RegExp(`(?<![\\p{L}])${word}(?![\\p{L}])`, 'iu').test(text)) return word;
  }
  return undefined;
}

function snippet(text, index) {
  return text
    .slice(Math.max(0, index - 30), index + 40)
    .replace(/\s+/gu, ' ')
    .trim();
}

/**
 * @param {{ route: string, html: string }[]} pages built HTML pages
 * @returns {string[]} problems, empty when the site is clean
 */
export function checkPages(pages) {
  const problems = [];
  for (const { route, html } of pages) {
    const stripped = stripLegalEntity(html);
    const text = textOf(stripped);
    const letter = text.search(TURKISH_LETTERS);
    if (letter >= 0)
      problems.push(`${route}: Turkish letters outside the legal-entity line: "${snippet(text, letter)}"`);
    const word = turkishWord(text);
    if (word) problems.push(`${route}: Turkish word "${word}"`);
    const locale = stripped.match(LOCALE);
    if (locale) problems.push(`${route}: Turkish locale marker ${locale[0]}`);
    if (!REFERENCE_ROUTES.includes(route)) {
      const ref = text.match(REFERENCES);
      if (ref) problems.push(`${route}: reference to "${ref[0]}" outside the privacy and legal notices`);
    }
  }
  return problems;
}

/**
 * Plain text with no allowances at all (the assistant's content index must not carry the legal line or
 * any Turkish reference).
 * @returns {string[]} problems
 */
export function checkText(name, text) {
  const problems = [];
  const letter = text.search(TURKISH_LETTERS);
  if (letter >= 0) problems.push(`${name}: Turkish letters: "${snippet(text, letter)}"`);
  const word = turkishWord(text);
  if (word) problems.push(`${name}: Turkish word "${word}"`);
  const ref = text.match(REFERENCES);
  if (ref) problems.push(`${name}: reference to "${ref[0]}"`);
  return problems;
}

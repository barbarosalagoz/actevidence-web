// Wording rules for the built site, in English and Turkish. Run by scripts/postbuild.mjs on every page;
// any problem fails the build. Kept free of framework imports so it is unit-testable.
//
//  1. Banned phrases: claims we never make, even negated ("not certified" still fails).
//  2. Approved sentences: the only disclaimers with fixed wording. They are taken out of the text before
//     the banned-phrase scan (the allowlist), and they are required: the footer sentence on every page,
//     the review sentence on the review page.
//  3. The previous starting price must not come back.

/** Exact, approved wording. tests/content-rules.test.ts checks these against the copy in src/i18n. */
export const APPROVED = {
  en: {
    footer: 'Not a legal opinion, a formal audit or a compliance certificate.',
    review: 'This is a technical readiness review, not legal advice.',
  },
  tr: {
    footer: 'Hukuki görüş, resmî denetim ya da uyum sertifikası değildir.',
    review: 'Bu bir teknik hazırlık incelemesidir, hukuki görüş değildir.',
  },
};

/** The pages that must carry the review sentence. */
export const REVIEW_ROUTES = { en: '/article-50-review/', tr: '/tr/madde-50-incelemesi/' };

/** English: matched on word boundaries, in any letter case. */
export const BANNED_EN = [
  ['certified', /\bcertified\b/i],
  ['fully compliant', /\bfully[\s-]compliant\b/i],
  ['full compliance', /\bfull compliance\b/i],
  ['100% compliant', /\b100\s?% compliant\b/i],
  ['guarantee / guaranteed', /\bguarantee[ds]?\b/i],
  ['tamper-proof', /\btamper[\s-]?proof\b/i],
  ['immutable', /\bimmutable\b/i],
  ['places left', /\b(?:seats?|spots?|places?) (?:left|remaining)\b/i],
];

/** Turkish: matched anywhere in the text after Turkish lower-casing, so suffixed forms fail too
 * ("garantili", "tam uyumlu", "kontenjanı"). */
export const BANNED_TR = [
  'sertifikalı',
  'tam uyum',
  'garanti',
  'değiştirilemez',
  'hukuki danışmanlık',
  'yer kaldı',
  'kontenjan',
];

/** Turkish role terms: the English term follows in brackets once per page, at the word's first use. */
export const GLOSSES = [
  ['uygulayıcı', 'deployer'],
  ['sağlayıcı', 'provider'],
];

/** House style for Turkish: no "ve" straight after a comma. */
const COMMA_VE = /,\s+ve\s/;

/** The old starting price, in the forms it could be written. */
export const OLD_PRICE = /€\s?490(?![\d.,]*\d)|\b490\s?(?:€|EUR\b|euros?\b)/i;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decode(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
    if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? whole;
    const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
  });
}

/** Everything a person or a search engine reads: text nodes, plus the description, title, alt and
 * aria-label attributes. Scripts and JSON data blocks are left out. */
export function visibleText(html) {
  const attrs = [...html.matchAll(/\s(?:content|alt|aria-label|title)="([^"]*)"/gi)].map((m) => m[1]);
  const body = html
    .replace(/<script\b[\s\S]*?<\/script\b[^>]*>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style\b[^>]*>/gi, ' ')
    .replace(/<!--(?:-?>|[\s\S]*?--!?>)/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decode(`${body} ${attrs.join(' ')}`)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Problems with the "uygulayıcı (deployer)" rule in a page's body text. */
export function glossProblems(text) {
  const lower = text.toLocaleLowerCase('tr');
  const problems = [];
  for (const [word, term] of GLOSSES) {
    const gloss = `(${term})`;
    const count = lower.split(gloss).length - 1;
    const first = lower.indexOf(word);
    if (first < 0) {
      if (count) problems.push(`"${gloss}" without "${word}"`);
      continue;
    }
    const rest = lower.slice(first + word.length).replace(/^\p{L}*/u, '');
    if (!rest.startsWith(` ${gloss}`)) problems.push(`the first "${word}" on the page needs "${gloss}" right after it`);
    if (count > 1) problems.push(`"${gloss}" appears ${count} times; only the first "${word}" takes it`);
  }
  return problems;
}

export function pageLang(html) {
  return html.match(/<html[^>]*\slang="([^"]+)"/i)?.[1] ?? '';
}

/**
 * @param {{ route: string, html: string }} page
 * @returns {string[]} human-readable problems; empty when the page follows the rules
 */
export function checkPage({ route, html }) {
  const problems = [];
  const lang = pageLang(html);
  const approved = APPROVED[lang];
  if (!approved) return [`<html lang="${lang}"> is not a language this site publishes`];
  if (route.startsWith('/tr/') !== (lang === 'tr')) problems.push(`address and <html lang="${lang}"> disagree`);

  let text = visibleText(html);
  if (!text.includes(approved.footer)) problems.push(`missing the approved footer sentence: "${approved.footer}"`);
  if (route === REVIEW_ROUTES[lang] && !text.includes(approved.review)) {
    problems.push(`missing the approved review sentence: "${approved.review}"`);
  }

  // The allowlist: approved sentences are exempt from the scans below.
  for (const sentences of Object.values(APPROVED)) {
    for (const sentence of Object.values(sentences)) text = text.split(sentence).join(' ');
  }
  for (const [label, re] of BANNED_EN) if (re.test(text)) problems.push(`banned phrase: "${label}"`);
  const lower = text.toLocaleLowerCase('tr');
  for (const phrase of BANNED_TR) if (lower.includes(phrase)) problems.push(`banned phrase: "${phrase}"`);
  if (lang === 'tr' && COMMA_VE.test(lower)) problems.push('Turkish style: "ve" straight after a comma');
  if (lang === 'tr') {
    const body = html.slice(Math.max(0, html.search(/<body[\s>]/i)));
    problems.push(...glossProblems(visibleText(body.replace(/\s(?:content|alt|aria-label|title)="[^"]*"/gi, ''))));
  }
  if (OLD_PRICE.test(text)) problems.push('the old starting price (€490) is back');
  return problems;
}

/** For files that are not pages (scripts, data, styles): only the old price is checked. */
export function hasOldPrice(content) {
  return OLD_PRICE.test(content);
}

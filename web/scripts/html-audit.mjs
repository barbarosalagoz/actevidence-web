// Checks that built HTML needs nothing beyond `script-src 'self'; style-src 'self'`.
// Non-executable data blocks (JSON, JSON-LD) are allowed: CSP does not apply to them.

const DATA_TYPES = new Set(['application/json', 'application/ld+json']);

/** @returns {string[]} human-readable problems; empty when the page is CSP-clean */
export function auditHtml(html) {
  const problems = [];
  for (const m of html.matchAll(/<script\b([^>]*)>/gi)) {
    const attrs = m[1];
    if (/\bsrc\s*=/.test(attrs)) continue;
    const type = attrs.match(/\btype\s*=\s*"([^"]*)"/i)?.[1]?.toLowerCase();
    if (!type || !DATA_TYPES.has(type)) problems.push(`inline executable <script${attrs}>`);
  }
  if (/<style\b/i.test(html)) problems.push('inline <style> element');
  if (/\sstyle\s*=\s*["']/i.test(html)) problems.push('inline style="" attribute');
  if (/\son[a-z]+\s*=\s*["']/i.test(html)) problems.push('inline event handler attribute');
  if (/\bhref\s*=\s*["']\s*javascript:/i.test(html)) problems.push('javascript: URL');
  return problems;
}

/** Keeps only the font preloads needed above the fold (latin subsets of the heading and body fonts). */
export const KEEP_PRELOADS = [/newsreader-latin-600-normal\./, /ibm-plex-sans-latin-400-normal\./];
export function trimFontPreloads(html) {
  return html.replace(/<link rel="preload" href="([^"]+\.woff2)"[^>]*>\s*/g, (tag, href) =>
    KEEP_PRELOADS.some((re) => re.test(href)) ? tag : '',
  );
}

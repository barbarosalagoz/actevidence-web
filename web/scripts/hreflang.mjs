// Checks the language links between built pages: each page that names a translation must be named back
// by it, every target must exist, and x-default must be the English page. Unit-testable, no imports.

/** @returns {Record<string, string>} hreflang -> absolute URL, from <link rel="alternate" hreflang> tags */
export function alternatesOf(html) {
  const found = {};
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    if (!/\brel="alternate"/i.test(tag)) continue;
    const lang = tag.match(/\bhreflang="([^"]+)"/i)?.[1];
    const href = tag.match(/\bhref="([^"]+)"/i)?.[1];
    if (lang && href) found[lang] = href;
  }
  return found;
}

/**
 * @param {{ route: string, html: string }[]} pages
 * @param {string} site origin, e.g. https://actevidence.tech
 * @returns {{ problems: string[], pairs: Map<string, Record<string, string>> }} pairs: route -> alternates
 */
export function checkHreflang(pages, site) {
  const problems = [];
  const pairs = new Map();
  const byUrl = new Map(pages.map((p) => [`${site}${p.route}`, alternatesOf(p.html)]));
  for (const { route } of pages) {
    const url = `${site}${route}`;
    const alt = byUrl.get(url);
    if (!Object.keys(alt).length) continue;
    pairs.set(route, alt);
    const own = route.startsWith('/tr/') ? 'tr' : 'en';
    if (alt[own] !== url) problems.push(`${route}: hreflang="${own}" should be the page itself`);
    if (alt['x-default'] !== alt.en) problems.push(`${route}: x-default should be the English page`);
    for (const lang of ['en', 'tr']) {
      const target = alt[lang];
      if (!target) {
        problems.push(`${route}: no hreflang="${lang}"`);
      } else if (!byUrl.has(target)) {
        problems.push(`${route}: hreflang="${lang}" points to ${target}, which was not built`);
      } else if (byUrl.get(target)[own] !== url) {
        problems.push(`${route}: ${target} does not link back`);
      }
    }
  }
  return { problems, pairs };
}

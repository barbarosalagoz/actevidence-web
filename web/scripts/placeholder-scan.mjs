// Finds unfinished-content markers in built HTML. Kept free of Astro imports so it is unit-testable.

/** Attribute rendered by <Placeholder>; the literal text marker catches hand-written drafts. */
export const MARKERS = [/data-placeholder="([^"]*)"/g, /\[TO COMPLETE(?::\s*([^\]]*))?\]/g];

/**
 * @param {string} route e.g. "/about/"
 * @param {string[]} allowedPrefixes routes where placeholders are expected (legal drafts)
 */
export function isAllowed(route, allowedPrefixes) {
  return allowedPrefixes.some((prefix) => route === prefix || route.startsWith(prefix));
}

/**
 * @param {{ route: string, html: string }[]} pages
 * @param {string[]} allowedPrefixes
 * @returns {{ blocking: { route: string, label: string }[], allowed: { route: string, label: string }[] }}
 */
export function scanPlaceholders(pages, allowedPrefixes) {
  const blocking = [];
  const allowed = [];
  for (const { route, html } of pages) {
    const labels = new Set();
    for (const re of MARKERS) {
      for (const match of html.matchAll(re)) labels.add((match[1] || 'unlabelled').trim());
    }
    for (const label of labels) {
      (isAllowed(route, allowedPrefixes) ? allowed : blocking).push({ route, label });
    }
  }
  return { blocking, allowed };
}

/** Maps a built file path (relative to the output dir) to its public route. */
export function fileToRoute(relativePath) {
  const posix = relativePath.split('\\').join('/');
  if (posix === 'index.html') return '/';
  if (posix.endsWith('/index.html')) return `/${posix.slice(0, -'index.html'.length)}`;
  return `/${posix.replace(/\.html$/, '')}`;
}

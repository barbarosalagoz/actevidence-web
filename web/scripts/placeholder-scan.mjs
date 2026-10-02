// Finds unfinished-content markers in built HTML. Kept free of framework imports so it is unit-testable.
// Production builds fail while a marker remains outside the legal drafts listed in postbuild.mjs
// (LEGAL_DRAFTS); the exemption goes once counsel has approved those drafts. Every marker names who
// must resolve it: the site owner or legal counsel.

/** Rendered by <Placeholder>: the label and who must resolve it. */
const COMPONENT = /data-placeholder="([^"]*)"(?:\s+data-placeholder-owner="([^"]*)")?/g;
/** Hand-written drafts: "[TO COMPLETE]" or "[TO COMPLETE: label]". The component's own visible tag
 * ("[TO COMPLETE · owner]") is not matched here, so a component marker is counted once. */
const TEXT = /\[TO COMPLETE(?::\s*([^\]]*))?\]/g;

/**
 * @param {string} route e.g. "/about/"
 * @param {string[]} allowedPrefixes routes where markers are expected (legal drafts under review)
 */
export function isAllowed(route, allowedPrefixes) {
  return allowedPrefixes.some((prefix) => route === prefix || route.startsWith(prefix));
}

/**
 * @typedef {{ route: string, label: string, owner: string }} Marker one per route and label
 * @param {{ route: string, html: string }[]} pages
 * @param {string[]} allowedPrefixes
 * @returns {{ blocking: Marker[], allowed: Marker[] }}
 */
export function scanPlaceholders(pages, allowedPrefixes) {
  const blocking = [];
  const allowed = [];
  for (const { route, html } of pages) {
    const labels = new Map();
    for (const m of html.matchAll(COMPONENT)) labels.set(unescape(m[1] || 'unlabelled'), m[2] || 'unassigned');
    for (const m of html.matchAll(TEXT)) {
      const label = unescape((m[1] || 'unlabelled').trim());
      if (!labels.has(label)) labels.set(label, 'unassigned');
    }
    for (const [label, owner] of labels) {
      (isAllowed(route, allowedPrefixes) ? allowed : blocking).push({ route, label, owner });
    }
  }
  return { blocking, allowed };
}

/**
 * Groups markers by owner for the build log: { counsel: [...], owner: [...] }.
 * @param {Marker[]} markers
 * @returns {Record<string, Marker[]>}
 */
export function byOwner(markers) {
  /** @type {Record<string, Marker[]>} */
  const groups = {};
  for (const m of markers) (groups[m.owner] ??= []).push(m);
  return groups;
}

/**
 * One indented block per owner, for the build log.
 * @param {Marker[]} markers
 */
export function formatByOwner(markers) {
  return Object.entries(byOwner(markers))
    .map(([owner, ms]) => `  ${owner} (${ms.length}):\n${ms.map((m) => `    ${m.route}  ${m.label}`).join('\n')}`)
    .join('\n');
}

/** Maps a built file path (relative to the output dir) to its public route. */
export function fileToRoute(relativePath) {
  const posix = relativePath.split('\\').join('/');
  if (posix === 'index.html') return '/';
  if (posix.endsWith('/index.html')) return `/${posix.slice(0, -'index.html'.length)}`;
  return `/${posix.replace(/\.html$/, '')}`;
}

/** React escapes attribute values; labels are compared and printed unescaped. */
function unescape(text) {
  return text
    .replaceAll('&quot;', '"')
    .replaceAll('&#x27;', "'")
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

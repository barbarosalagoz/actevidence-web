// Finds unfinished-content markers in built HTML. Kept free of framework imports so it is unit-testable.
// Production builds fail while any marker remains, on every page: the legal drafts included. Nothing
// launches until the owner and counsel have resolved every one.

/** Rendered by <Placeholder>: the label and who must resolve it. */
const COMPONENT = /data-placeholder="([^"]*)"(?:\s+data-placeholder-owner="([^"]*)")?/g;
/** Hand-written drafts: "[TO COMPLETE]" or "[TO COMPLETE: label]". The component's own visible tag
 * ("[TO COMPLETE · owner]") is not matched here, so a component marker is counted once. */
const TEXT = /\[TO COMPLETE(?::\s*([^\]]*))?\]/g;

/**
 * @param {{ route: string, html: string }[]} pages
 * @returns {{ route: string, label: string, owner: string }[]} every marker, once per route and label
 */
export function scanPlaceholders(pages) {
  const found = [];
  for (const { route, html } of pages) {
    const labels = new Map();
    for (const m of html.matchAll(COMPONENT)) labels.set(unescape(m[1] || 'unlabelled'), m[2] || 'unassigned');
    for (const m of html.matchAll(TEXT)) {
      const label = unescape((m[1] || 'unlabelled').trim());
      if (!labels.has(label)) labels.set(label, 'unassigned');
    }
    for (const [label, owner] of labels) found.push({ route, label, owner });
  }
  return found;
}

/** Groups markers by owner for the build log: { counsel: [...], owner: [...] }. */
export function byOwner(markers) {
  const groups = {};
  for (const m of markers) (groups[m.owner] ??= []).push(m);
  return groups;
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

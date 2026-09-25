// Shared by the brand build and its tests.

/** Where the official mark sits in the OG image (pixels). */
export const OG = { width: 1200, height: 630, pad: 88, mark: { x: 88, y: 80, size: 64 } };

/** The drawing elements of an official mark: everything inside <svg>, minus the C2PA <metadata>. */
export function markInner(svg) {
  const s = svg.toString('utf8');
  const open = s.indexOf('>', s.indexOf('<svg')) + 1;
  const close = s.lastIndexOf('</svg>');
  return s
    .slice(open, close)
    .replace(/<metadata>[\s\S]*?<\/metadata>/, '')
    .trim();
}

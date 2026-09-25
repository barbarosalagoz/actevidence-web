import { describe, expect, it } from 'vitest';
import { auditHtml, trimFontPreloads } from '../scripts/html-audit.mjs';

describe('CSP audit of built HTML', () => {
  it('accepts external scripts and JSON data blocks', () => {
    expect(
      auditHtml(
        '<script src="/a.js" type="module"></script><script type="application/json">{}</script><script type="application/ld+json">{}</script>',
      ),
    ).toEqual([]);
  });
  it('rejects inline scripts, styles, style attributes, handlers and javascript: URLs', () => {
    expect(auditHtml('<script>alert(1)</script>')).toHaveLength(1);
    expect(auditHtml('<script type="module">x()</script>')).toHaveLength(1);
    expect(auditHtml('<style>a{}</style>')).toEqual(['inline <style> element']);
    expect(auditHtml('<p style="color:red">x</p>')).toEqual(['inline style="" attribute']);
    expect(auditHtml('<img onerror="x()">')).toEqual(['inline event handler attribute']);
    expect(auditHtml('<a href="javascript:x()">x</a>')).toEqual(['javascript: URL']);
  });
  it('keeps only the above-the-fold font preloads', () => {
    const html =
      '<link rel="preload" href="/assets/static/newsreader-latin-600-normal.a.woff2" as="font" type="font/woff2" crossorigin>' +
      '<link rel="preload" href="/assets/static/newsreader-latin-ext-600-normal.b.woff2" as="font" type="font/woff2" crossorigin>' +
      '<link rel="preload" href="/assets/static/ibm-plex-mono-latin-500-normal.c.woff2" as="font" type="font/woff2" crossorigin>';
    const out = trimFontPreloads(html);
    expect(out).toContain('newsreader-latin-600');
    expect(out).not.toContain('latin-ext');
    expect(out).not.toContain('plex-mono');
  });
});

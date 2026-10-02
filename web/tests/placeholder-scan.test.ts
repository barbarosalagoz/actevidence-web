import { describe, expect, it } from 'vitest';
import { byOwner, fileToRoute, formatByOwner, scanPlaceholders } from '../scripts/placeholder-scan.mjs';

const allowed = ['/terms/'];

describe('placeholder guard scanning', () => {
  it('blocks markers outside the legal drafts and allows them on the drafts, with their owner', () => {
    const { blocking, allowed: ok } = scanPlaceholders(
      [
        { route: '/about/', html: '<div data-placeholder="Founder photo" data-placeholder-owner="owner">x</div>' },
        {
          route: '/privacy/',
          html: '<span data-placeholder="Retention period" data-placeholder-owner="counsel"></span>',
        },
        { route: '/terms/', html: '<p>[TO COMPLETE: governing law]</p>' },
        { route: '/', html: '<p>All done</p>' },
      ],
      allowed,
    );
    expect(blocking).toEqual([
      { route: '/about/', label: 'Founder photo', owner: 'owner' },
      { route: '/privacy/', label: 'Retention period', owner: 'counsel' },
    ]);
    expect(ok).toEqual([{ route: '/terms/', label: 'governing law', owner: 'unassigned' }]);
  });
  it('detects hand-written text markers too', () => {
    const { blocking } = scanPlaceholders([{ route: '/', html: '<p>[TO COMPLETE]</p>' }], allowed);
    expect(blocking).toEqual([{ route: '/', label: 'unlabelled', owner: 'unassigned' }]);
  });
  it('does not treat look-alike routes as legal drafts', () => {
    const { blocking } = scanPlaceholders([{ route: '/terms-extra/', html: 'data-placeholder="x"' }], allowed);
    expect(blocking).toHaveLength(1);
  });
  it('counts a component marker once, not again for its visible tag', () => {
    const html =
      '<span data-placeholder="EU representative" data-placeholder-owner="counsel"><span>[TO COMPLETE · counsel]</span><span>EU representative</span></span>';
    expect(scanPlaceholders([{ route: '/privacy/', html }], allowed).blocking).toHaveLength(1);
  });
  it('unescapes labels', () => {
    const html = '<span data-placeholder="Cloudflare&#x27;s log retention" data-placeholder-owner="owner"></span>';
    expect(scanPlaceholders([{ route: '/privacy/', html }], allowed).blocking[0]?.label).toBe(
      "Cloudflare's log retention",
    );
  });
  it('groups markers by owner for the build log', () => {
    const markers = [
      { route: '/terms/', label: 'Governing law', owner: 'counsel' },
      { route: '/about/', label: 'Founder photo', owner: 'owner' },
      { route: '/terms/', label: 'VAT treatment', owner: 'counsel' },
    ];
    expect(Object.keys(byOwner(markers)).sort()).toEqual(['counsel', 'owner']);
    expect(byOwner(markers).counsel).toHaveLength(2);
    expect(formatByOwner(markers)).toBe(
      '  counsel (2):\n    /terms/  Governing law\n    /terms/  VAT treatment\n  owner (1):\n    /about/  Founder photo',
    );
  });
  it('maps built files to routes', () => {
    expect(fileToRoute('index.html')).toBe('/');
    expect(fileToRoute('about/index.html')).toBe('/about/');
    expect(fileToRoute('404.html')).toBe('/404');
  });
});

import { describe, expect, it } from 'vitest';
import { byOwner, fileToRoute, scanPlaceholders } from '../scripts/placeholder-scan.mjs';

describe('placeholder guard scanning', () => {
  it('finds markers on every page, legal drafts included, with their owner', () => {
    const found = scanPlaceholders([
      { route: '/about/', html: '<div data-placeholder="Founder photo" data-placeholder-owner="owner">x</div>' },
      {
        route: '/privacy/',
        html: '<span data-placeholder="Retention period" data-placeholder-owner="counsel"></span>',
      },
      { route: '/terms/', html: '<p>[TO COMPLETE: governing law]</p>' },
      { route: '/', html: '<p>All done</p>' },
    ]);
    expect(found).toEqual([
      { route: '/about/', label: 'Founder photo', owner: 'owner' },
      { route: '/privacy/', label: 'Retention period', owner: 'counsel' },
      { route: '/terms/', label: 'governing law', owner: 'unassigned' },
    ]);
    expect(Object.keys(byOwner(found)).sort()).toEqual(['counsel', 'owner', 'unassigned']);
  });
  it('detects hand-written text markers too', () => {
    expect(scanPlaceholders([{ route: '/', html: '<p>[TO COMPLETE]</p>' }])).toEqual([
      { route: '/', label: 'unlabelled', owner: 'unassigned' },
    ]);
  });
  it('counts a component marker once, not again for its visible tag', () => {
    const html =
      '<span data-placeholder="EU representative" data-placeholder-owner="counsel"><span>[TO COMPLETE · counsel]</span><span>EU representative</span></span>';
    expect(scanPlaceholders([{ route: '/privacy/', html }])).toHaveLength(1);
  });
  it('unescapes labels', () => {
    const html = '<span data-placeholder="Cloudflare&#x27;s log retention" data-placeholder-owner="owner"></span>';
    expect(scanPlaceholders([{ route: '/privacy/', html }])[0]?.label).toBe("Cloudflare's log retention");
  });
  it('maps built files to routes', () => {
    expect(fileToRoute('index.html')).toBe('/');
    expect(fileToRoute('about/index.html')).toBe('/about/');
    expect(fileToRoute('404.html')).toBe('/404');
  });
});

import { describe, expect, it } from 'vitest';
import { fileToRoute, scanPlaceholders } from '../integrations/placeholder-scan.mjs';

const allowed = ['/privacy/', '/cookies/', '/terms/'];

describe('placeholder guard scanning', () => {
  it('blocks markers outside legal pages and allows them on legal pages', () => {
    const { blocking, allowed: ok } = scanPlaceholders(
      [
        { route: '/about/', html: '<div data-placeholder="Founder photo">x</div>' },
        { route: '/privacy/', html: '<span data-placeholder="Retention period"></span>' },
        { route: '/terms/', html: '<p>[TO COMPLETE: governing law]</p>' },
        { route: '/', html: '<p>All done</p>' },
      ],
      allowed,
    );
    expect(blocking).toEqual([{ route: '/about/', label: 'Founder photo' }]);
    expect(ok).toHaveLength(2);
  });
  it('detects hand-written text markers too', () => {
    const { blocking } = scanPlaceholders([{ route: '/', html: '<p>[TO COMPLETE]</p>' }], allowed);
    expect(blocking).toEqual([{ route: '/', label: 'unlabelled' }]);
  });
  it('does not treat look-alike routes as legal pages', () => {
    const { blocking } = scanPlaceholders([{ route: '/privacy-extra/', html: 'data-placeholder="x"' }], allowed);
    expect(blocking).toHaveLength(1);
  });
  it('maps built files to routes', () => {
    expect(fileToRoute('index.html')).toBe('/');
    expect(fileToRoute('about/index.html')).toBe('/about/');
    expect(fileToRoute('404.html')).toBe('/404');
  });
});

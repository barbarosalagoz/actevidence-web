import { describe, expect, it } from 'vitest';
import { alternates, articlePath, localeOf, route, routes } from '@/i18n/routes';
import { alternatesOf, checkHreflang } from '../scripts/hreflang.mjs';

describe('routes', () => {
  it('tells the language from the address, with or without the trailing slash', () => {
    expect(localeOf('/')).toBe('en');
    expect(localeOf('/about')).toBe('en');
    expect(localeOf('/tr')).toBe('tr');
    expect(localeOf('/tr/hakkimizda')).toBe('tr');
    expect(localeOf('/training/')).toBe('en'); // starts with "tr", is not Turkish
  });

  it('keeps every Turkish page under /tr/ and every address unique, ASCII and slash-terminated', () => {
    const all = Object.values(routes).flatMap((r) => [r.en, r.tr]);
    expect(new Set(all).size).toBe(all.length);
    for (const r of Object.values(routes)) {
      expect(r.tr.startsWith('/tr/')).toBe(true);
      expect(r.en.startsWith('/tr/')).toBe(false);
      for (const path of [r.en, r.tr]) expect(path).toMatch(/^\/([a-z0-9-]+\/)*$/);
    }
  });

  it('pairs each page with its translation, from either side', () => {
    expect(route('pricing', 'tr')).toBe('/tr/fiyatlar/');
    expect(alternates('/about')).toEqual({ en: '/about/', tr: '/tr/hakkimizda/' });
    expect(alternates('/tr/hakkimizda/')).toEqual({ en: '/about/', tr: '/tr/hakkimizda/' });
    expect(alternates('/tr')).toEqual({ en: '/', tr: '/tr/' });
    const article = { en: articlePath('article-50-in-practice', 'en'), tr: articlePath('uygulamada-madde-50', 'tr') };
    expect(alternates(article.en)).toEqual(article);
    expect(alternates(article.tr)).toEqual(article);
  });

  it('gives no translation for English-only pages', () => {
    for (const path of ['/terms/', '/contact/thanks/', '/does-not-exist/', '/resources/co-authored-article/']) {
      expect(alternates(path)).toBeUndefined();
    }
  });
});

describe('hreflang check on built pages', () => {
  const SITE = 'https://actevidence.tech';
  const head = (en: string, tr: string) =>
    `<link rel="alternate" hrefLang="en" href="${SITE}${en}"/><link rel="alternate" hrefLang="tr" href="${SITE}${tr}"/>` +
    `<link rel="alternate" hrefLang="x-default" href="${SITE}${en}"/>`;

  it('reads the alternates of a page', () => {
    expect(alternatesOf(head('/about/', '/tr/hakkimizda/'))).toEqual({
      en: `${SITE}/about/`,
      tr: `${SITE}/tr/hakkimizda/`,
      'x-default': `${SITE}/about/`,
    });
  });

  it('accepts reciprocal pairs and pages without a translation', () => {
    const { problems, pairs } = checkHreflang(
      [
        { route: '/about/', html: head('/about/', '/tr/hakkimizda/') },
        { route: '/tr/hakkimizda/', html: head('/about/', '/tr/hakkimizda/') },
        { route: '/terms/', html: '<link rel="canonical" href="x"/>' },
      ],
      SITE,
    );
    expect(problems).toEqual([]);
    expect([...pairs.keys()]).toEqual(['/about/', '/tr/hakkimizda/']);
  });

  it('rejects a missing target, a one-way link and a wrong x-default', () => {
    const missing = checkHreflang([{ route: '/about/', html: head('/about/', '/tr/hakkimizda/') }], SITE);
    expect(missing.problems.join()).toMatch(/was not built/);
    const oneWay = checkHreflang(
      [
        { route: '/about/', html: head('/about/', '/tr/hakkimizda/') },
        { route: '/tr/hakkimizda/', html: head('/', '/tr/hakkimizda/') },
        { route: '/', html: '' },
      ],
      SITE,
    );
    expect(oneWay.problems.join()).toMatch(/does not link back/);
    const xDefault = head('/about/', '/tr/hakkimizda/').replace(
      `hrefLang="x-default" href="${SITE}/about/"`,
      `hrefLang="x-default" href="${SITE}/tr/hakkimizda/"`,
    );
    expect(checkHreflang([{ route: '/about/', html: xDefault }], SITE).problems.join()).toMatch(/x-default/);
  });
});

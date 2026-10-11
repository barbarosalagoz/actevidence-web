// Every page that exists in both languages, with its English and Turkish address. The header, the footer,
// the language link and the hreflang tags all read this table. Pages that are not listed here (terms,
// the form's thank-you page, 404) exist in English only.

export type Locale = 'en' | 'tr';
export const LOCALES: readonly Locale[] = ['en', 'tr'];
export const DEFAULT_LOCALE: Locale = 'en';

export const routes = {
  home: { en: '/', tr: '/tr/' },
  review: { en: '/article-50-review/', tr: '/tr/madde-50-incelemesi/' },
  pricing: { en: '/pricing/', tr: '/tr/fiyatlar/' },
  training: { en: '/team-training/', tr: '/tr/ekip-egitimi/' },
  partnerships: { en: '/partnerships/', tr: '/tr/is-birlikleri/' },
  sampleReport: { en: '/sample-report/', tr: '/tr/ornek-rapor/' },
  about: { en: '/about/', tr: '/tr/hakkimizda/' },
  resources: { en: '/resources/', tr: '/tr/kaynaklar/' },
  contact: { en: '/contact/', tr: '/tr/iletisim/' },
  privacy: { en: '/privacy/', tr: '/tr/gizlilik/' },
  cookies: { en: '/cookies/', tr: '/tr/cerezler/' },
  imprint: { en: '/imprint/', tr: '/tr/kunye/' },
} as const satisfies Record<string, Record<Locale, string>>;

export type RouteKey = keyof typeof routes;

/** Articles published in both languages: the slug under /resources/ and under /tr/kaynaklar/. */
export const articleSlugs: readonly Record<Locale, string>[] = [
  { en: 'article-50-in-practice', tr: 'uygulamada-madde-50' },
];

/** Vike drops the trailing slash from urlPathname while prerendering; every lookup goes through this. */
function withSlash(pathname: string): string {
  return pathname.endsWith('/') ? pathname : `${pathname}/`;
}

export function localeOf(pathname: string): Locale {
  return withSlash(pathname).startsWith('/tr/') ? 'tr' : 'en';
}

export function route(key: RouteKey, locale: Locale): string {
  return routes[key][locale];
}

export function articlePath(slug: string, locale: Locale): string {
  return `${routes.resources[locale]}${slug}/`;
}

/** The same page in each language, or undefined when the page exists in one language only. */
export function alternates(pathname: string): Record<Locale, string> | undefined {
  const path = withSlash(pathname);
  const locale = localeOf(path);
  for (const pair of Object.values(routes)) if (pair[locale] === path) return pair;
  for (const slugs of articleSlugs) {
    if (articlePath(slugs[locale], locale) === path) {
      return { en: articlePath(slugs.en, 'en'), tr: articlePath(slugs.tr, 'tr') };
    }
  }
  return undefined;
}

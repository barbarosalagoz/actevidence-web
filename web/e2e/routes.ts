/** Every page that exists in both languages: [English, Turkish]. */
export const PAIRS = [
  ['/', '/tr/'],
  ['/article-50-review/', '/tr/madde-50-incelemesi/'],
  ['/pricing/', '/tr/fiyatlar/'],
  ['/team-training/', '/tr/ekip-egitimi/'],
  ['/partnerships/', '/tr/is-birlikleri/'],
  ['/sample-report/', '/tr/ornek-rapor/'],
  ['/about/', '/tr/hakkimizda/'],
  ['/resources/', '/tr/kaynaklar/'],
  ['/resources/article-50-in-practice/', '/tr/kaynaklar/uygulamada-madde-50/'],
  ['/contact/', '/tr/iletisim/'],
  ['/privacy/', '/tr/gizlilik/'],
  ['/cookies/', '/tr/cerezler/'],
  ['/imprint/', '/tr/kunye/'],
] as const;

/** English only: the optional form's thank-you page. Draft terms are not public routes. */
export const ENGLISH_ONLY = ['/contact/thanks/'] as const;

/** Draft route and direct artifacts must remain inaccessible through static-host URL handling. */
export const UNPUBLISHED_PATHS = [
  '/terms',
  '/terms/',
  '/terms.html',
  '/terms/index.html',
  '/terms/index.pageContext.json',
  '/terms.pageContext.json',
  '/pages/terms/DraftPage.tsx',
] as const;

export const TURKISH_ROUTES = PAIRS.map(([, tr]) => tr);
export const ROUTES = [...PAIRS.map(([en]) => en), ...ENGLISH_ONLY, ...TURKISH_ROUTES];

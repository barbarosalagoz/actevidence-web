/** Every page that exists in both languages: [English, Turkish]. */
export const PAIRS = [
  ['/', '/tr/'],
  ['/article-50-review/', '/tr/madde-50-incelemesi/'],
  ['/pricing/', '/tr/fiyatlar/'],
  ['/team-training/', '/tr/ekip-egitimi/'],
  ['/sample-report/', '/tr/ornek-rapor/'],
  ['/about/', '/tr/hakkimizda/'],
  ['/resources/', '/tr/kaynaklar/'],
  ['/resources/article-50-in-practice/', '/tr/kaynaklar/uygulamada-madde-50/'],
  ['/contact/', '/tr/iletisim/'],
  ['/privacy/', '/tr/gizlilik/'],
  ['/cookies/', '/tr/cerezler/'],
  ['/imprint/', '/tr/kunye/'],
] as const;

/** English only: the form's thank-you page and the unlisted terms draft. */
export const ENGLISH_ONLY = ['/contact/thanks/', '/terms/'] as const;

export const TURKISH_ROUTES = PAIRS.map(([, tr]) => tr);
export const ROUTES = [...PAIRS.map(([en]) => en), ...ENGLISH_ONLY, ...TURKISH_ROUTES];

/** Pages added with the Turkish launch. The live check (e2e/live.e2e.ts) skips them until their first
 * deploy, unless LIVE_NEW_PAGES=1; see .github/workflows/live-check.yml. */
export const NEW_AT_TR_LAUNCH: readonly string[] = ['/pricing/', ...TURKISH_ROUTES];

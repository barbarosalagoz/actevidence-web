export const ROUTES = [
  '/',
  '/article-50-review/',
  '/team-training/',
  '/sample-report/',
  '/about/',
  '/resources/',
  '/resources/article-50-in-practice/',
  '/contact/',
  '/contact/thanks/',
  '/privacy/',
  '/cookies/',
  '/imprint/',
  '/terms/',
] as const;

/** Built only with PUBLIC_ENV__ASSISTANT=1. */
export const ASSISTANT_ROUTES = ['/assistant/', '/assistant/how-it-works/'] as const;
export const assistantEnabled = process.env.PUBLIC_ENV__ASSISTANT === '1';
/** Every page of the build under test. */
export const ALL_ROUTES: readonly string[] = assistantEnabled ? [...ROUTES, ...ASSISTANT_ROUTES] : ROUTES;

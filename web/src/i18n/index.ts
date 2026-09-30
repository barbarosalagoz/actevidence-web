// Page copy lives in typed per-locale modules: src/i18n/en/ and src/i18n/tr/ have the same files, and the
// `Copy` type makes the Turkish modules match the English shape. Pages read their copy with useCopy(), so
// one page component serves both /about/ and /tr/hakkimizda/. Addresses come from ./routes.
import { usePageContext } from 'vike-react/usePageContext';
import { type Pricing, pricing } from '@/config/pricing';
import { en } from './en';
import { type Locale, type RouteKey, localeOf, route } from './routes';
import { tr } from './tr';
import type { Widen } from './widen';

export type { Locale, RouteKey } from './routes';
// The sample report module is typed by hand (its findings carry a Status), so it is not widened.
export type Copy = Omit<Widen<typeof en>, 'sampleReport'> & { sampleReport: typeof en.sampleReport };

export const locales: Record<Locale, Copy> = { en, tr };

/** The language of the page being rendered, from its address. Works at build time and in the browser. */
export function useLocale(): Locale {
  return localeOf(usePageContext().urlPathname);
}

export function useCopy(): Copy {
  return locales[useLocale()];
}

export function usePricing(): Pricing {
  return pricing[useLocale()];
}

/** `to('contact')` is "/contact/" on an English page and "/tr/iletisim/" on a Turkish one. */
export function useRoutes(): (key: RouteKey) => string {
  const locale = useLocale();
  return (key) => route(key, locale);
}

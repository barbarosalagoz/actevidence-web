import { priceOf } from '@/config/pricing';
import type { Locale } from '@/i18n/routes';

const capitalise = (text: string, locale: Locale) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

/**
 * The review page's meta description with the price from src/config/pricing.ts. +config.ts files cannot
 * use hooks, so they pass their locale and the `meta.description` of that locale's copy. The copy marks
 * the places with {price} and {unit}; {Price} and {Unit} start with a capital letter.
 */
export function reviewDescription(locale: Locale, template: string): string {
  const { price, unit = '' } = priceOf(locale, 'review');
  return template
    .replace('{price}', price)
    .replace('{Price}', capitalise(price, locale))
    .replace('{unit}', unit)
    .replace('{Unit}', capitalise(unit, locale));
}

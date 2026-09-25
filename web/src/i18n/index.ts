// Page copy lives in typed per-locale modules. To add Turkish later: create src/i18n/tr/ mirroring
// src/i18n/en/ (the `Copy` type enforces the same shape), add 'tr' to astro.config.mjs i18n.locales,
// and add localized routes under src/pages/tr/. Do not publish partial or machine-translated copy.
import { en } from './en';

export const locales = { en } as const;
export type Locale = keyof typeof locales;
export type Copy = typeof en;

export function useCopy(locale: Locale = 'en'): Copy {
  return locales[locale];
}

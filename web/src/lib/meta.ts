import { site } from '@/config/site';

/** "Article 50 Review" → "Article 50 Review · ActEvidence" */
export const pageTitle = (title: string) => `${title} · ${site.name}`;

/** Canonical URL with the site's trailing-slash convention (Vike's urlPathname drops it when prerendering). */
export function canonicalPath(pathname: string): string {
  if (pathname === '/' || pathname.endsWith('/')) return pathname;
  return /\.[a-z0-9]+$/i.test(pathname) ? pathname : `${pathname}/`;
}

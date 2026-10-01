import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOCALES, type Locale, articleSlugs, routes } from '@/i18n/routes';
import { type Article, parseArticle, publishedArticles } from '@/lib/resources';

function load(locale: Locale): Article[] {
  const dir = new URL(`../src/content/resources/${locale}/`, import.meta.url);
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => parseArticle(`/src/content/resources/${locale}/${f}`, readFileSync(new URL(f, dir), 'utf8')));
}

const byLocale: Record<Locale, Article[]> = { en: load('en'), tr: load('tr') };
const all = LOCALES.flatMap((locale) => byLocale[locale]);
const published = (locale: Locale) => byLocale[locale].filter((a) => a.meta.status === 'published');
const day = (d: Date) => d.toISOString().slice(0, 10);

describe('resources', () => {
  it('every article passes the front-matter schema', () => {
    expect(byLocale.en.length).toBeGreaterThanOrEqual(2);
    expect(byLocale.tr.length).toBeGreaterThanOrEqual(1);
  });
  it('every article sits in the folder of its language', () => {
    for (const locale of LOCALES) for (const a of byLocale[locale]) expect(a.meta.lang, a.slug).toBe(locale);
  });
  it('published articles cite only official Commission sources, with access dates', () => {
    for (const a of all.filter((x) => x.meta.status === 'published')) {
      expect(a.meta.sources.length).toBeGreaterThan(0);
      for (const src of a.meta.sources) {
        expect(src.url).toMatch(/^https:\/\/(ai-act-service-desk|digital-strategy)\.ec\.europa\.eu\//);
        expect(src.accessed.getTime()).toBeLessThanOrEqual(a.meta.lastReviewed.getTime());
      }
    }
  });
  it('the co-authored slot stays a draft until it is complete, in English only', () => {
    expect(byLocale.en.find((a) => a.slug === 'co-authored-article')?.meta.status).toBe('draft');
    expect(byLocale.tr.some((a) => a.meta.translationKey === 'co-authored-article')).toBe(false);
  });
  it('rendered article HTML contains no inline styles or scripts', () => {
    for (const a of all) expect(a.html, a.slug).not.toMatch(/<script|<style|\sstyle=|\son[a-z]+=/i);
  });
  it('publishedArticles() returns each language’s published articles and never a draft', () => {
    for (const locale of LOCALES) {
      const slugs = publishedArticles(locale).map((a) => a.slug);
      expect(slugs.sort()).toEqual(
        published(locale)
          .map((a) => a.slug)
          .sort(),
      );
    }
    expect(publishedArticles().map((a) => a.slug)).toEqual(publishedArticles('en').map((a) => a.slug));
  });
});

describe('resources: Turkish articles and their English originals', () => {
  it('a published Turkish article has the same key, dates and source URLs as its English counterpart', () => {
    expect(published('tr').length).toBeGreaterThanOrEqual(1);
    for (const tr of published('tr')) {
      const en = published('en').find((a) => a.meta.translationKey === tr.meta.translationKey);
      expect(
        en,
        `${tr.slug}: no published English article with translationKey "${tr.meta.translationKey}"`,
      ).toBeDefined();
      expect(day(tr.meta.published)).toBe(day(en!.meta.published));
      expect(day(tr.meta.lastReviewed)).toBe(day(en!.meta.lastReviewed));
      expect(tr.meta.sources.map((x) => x.url)).toEqual(en!.meta.sources.map((x) => x.url));
      // The sources are English pages: title, publisher and dates are carried over unchanged.
      expect(tr.meta.sources).toEqual(en!.meta.sources);
    }
  });
  it('every pair in articleSlugs is two published articles sharing a translationKey', () => {
    for (const pair of articleSlugs) {
      const en = published('en').find((a) => a.slug === pair.en);
      const tr = published('tr').find((a) => a.slug === pair.tr);
      expect(en, `no published English article "${pair.en}"`).toBeDefined();
      expect(tr, `no published Turkish article "${pair.tr}"`).toBeDefined();
      expect(tr!.meta.translationKey).toBe(en!.meta.translationKey);
    }
  });
  it('every published Turkish article is listed in articleSlugs, so it gets its hreflang pair', () => {
    const listed = articleSlugs.map((pair) => pair.tr);
    for (const a of published('tr')) expect(listed, a.slug).toContain(a.slug);
  });
  it('a translationKey is used at most once per language', () => {
    for (const locale of LOCALES) {
      const keys = byLocale[locale].map((a) => a.meta.translationKey);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
  it('links inside a Turkish article stay on the Turkish site', () => {
    const turkish = new Set<string>(Object.values(routes).map((r) => r.tr));
    for (const a of published('tr')) {
      const internal = [...a.html.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1]!);
      for (const href of internal) expect(turkish, `${a.slug}: ${href}`).toContain(href.split(/[?#]/)[0]);
    }
  });
});

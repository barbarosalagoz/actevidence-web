// The data behind the resources pages, shared by the English routes (pages/resources/) and the Turkish
// ones (pages/tr/kaynaklar/). Build-time only, like ./resources.
import type { Locale } from '@/i18n/routes';
import { isoDate } from './dates';
import { publishedArticles } from './resources';

/** The cards on the index page, newest first. */
export function articleList(locale: Locale) {
  return publishedArticles(locale).map((a) => ({
    slug: a.slug,
    title: a.meta.title,
    description: a.meta.description,
    lastReviewed: isoDate(a.meta.lastReviewed),
  }));
}
export type ArticleListData = ReturnType<typeof articleList>;

/** One published article in the given language, or undefined when the slug is unknown there. */
export function articleData(locale: Locale, slug: string | undefined) {
  const article = publishedArticles(locale).find((a) => a.slug === slug);
  if (!article) return undefined;
  const { meta } = article;
  return {
    slug: article.slug,
    html: article.html,
    title: meta.title,
    description: meta.description,
    authors: meta.authors,
    published: isoDate(meta.published),
    lastReviewed: isoDate(meta.lastReviewed),
    sources: meta.sources.map((x) => ({
      ...x,
      accessed: isoDate(x.accessed),
      updated: x.updated ? isoDate(x.updated) : null,
    })),
  };
}
export type ArticleData = NonNullable<ReturnType<typeof articleData>>;

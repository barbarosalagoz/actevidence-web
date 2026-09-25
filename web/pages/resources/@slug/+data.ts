import type { PageContextServer } from 'vike/types';
import { render } from 'vike/abort';
import { useConfig } from 'vike-react/useConfig';
import { pageTitle } from '@/lib/meta';
import { publishedArticles } from '@/lib/resources';

export function data(pageContext: PageContextServer) {
  const article = publishedArticles('en').find((a) => a.slug === pageContext.routeParams.slug);
  if (!article) throw render(404);
  // useConfig() is Vike's documented API inside +data hooks (https://vike.dev/useConfig), not a React hook here.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const config = useConfig();
  config({ title: pageTitle(article.meta.title), description: article.meta.description });
  const { meta } = article;
  return {
    slug: article.slug,
    html: article.html,
    title: meta.title,
    description: meta.description,
    authors: meta.authors,
    published: meta.published.toISOString().slice(0, 10),
    lastReviewed: meta.lastReviewed.toISOString().slice(0, 10),
    sources: meta.sources.map((x) => ({
      ...x,
      accessed: x.accessed.toISOString().slice(0, 10),
      updated: x.updated?.toISOString().slice(0, 10) ?? null,
    })),
  };
}
export type Data = ReturnType<typeof data>;

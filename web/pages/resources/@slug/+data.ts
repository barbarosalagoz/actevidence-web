import type { PageContextServer } from 'vike/types';
import { render } from 'vike/abort';
import { useConfig } from 'vike-react/useConfig';
import { pageTitle } from '@/lib/meta';
import { type ArticleData, articleData } from '@/lib/resource-data';

export function data(pageContext: PageContextServer): ArticleData {
  const article = articleData('en', pageContext.routeParams.slug);
  if (!article) throw render(404);
  // useConfig() is Vike's documented API inside +data hooks (https://vike.dev/useConfig), not a React hook here.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const config = useConfig();
  config({ title: pageTitle(article.title), description: article.description });
  return article;
}
export type Data = ArticleData;

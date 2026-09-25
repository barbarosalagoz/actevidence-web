import { publishedArticles } from '@/lib/resources';

export function onBeforePrerenderStart() {
  return publishedArticles('en').map((a) => `/resources/${a.slug}/`);
}

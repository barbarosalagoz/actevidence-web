import { publishedArticles } from '@/lib/resources';

export function onBeforePrerenderStart() {
  return publishedArticles().map((a) => `/resources/${a.slug}/`);
}

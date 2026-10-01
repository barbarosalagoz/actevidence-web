import { articlePath } from '@/i18n/routes';
import { publishedArticles } from '@/lib/resources';

export function onBeforePrerenderStart() {
  return publishedArticles('en').map((a) => articlePath(a.slug, 'en'));
}

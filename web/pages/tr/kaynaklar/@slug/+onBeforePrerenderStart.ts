import { articlePath } from '@/i18n/routes';
import { publishedArticles } from '@/lib/resources';

export function onBeforePrerenderStart() {
  return publishedArticles('tr').map((a) => articlePath(a.slug, 'tr'));
}

import { publishedArticles } from '@/lib/resources';

export function data() {
  return publishedArticles('en').map((a) => ({
    slug: a.slug,
    title: a.meta.title,
    description: a.meta.description,
    lastReviewed: a.meta.lastReviewed.toISOString().slice(0, 10),
  }));
}
export type Data = ReturnType<typeof data>;

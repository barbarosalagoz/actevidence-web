import { getCollection, type CollectionEntry } from 'astro:content';
import type { Locale } from '@/i18n';

export type Resource = CollectionEntry<'resources'>;

/** Published articles for a locale, newest first. Drafts are never returned. */
export async function publishedResources(locale: Locale = 'en'): Promise<Resource[]> {
  const entries = await getCollection('resources', (e) => e.data.status === 'published' && e.data.lang === locale);
  return entries.sort((a, b) => b.data.published.getTime() - a.data.published.getTime());
}

/** "en/article-50-in-practice" → "article-50-in-practice" */
export function resourceSlug(entry: Resource): string {
  return entry.id.replace(/^[a-z]{2}\//, '');
}

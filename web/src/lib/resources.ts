// Build-time article loading. Only imported from +data/+onBeforePrerenderStart hooks, which run on the
// server during prerendering, so none of this reaches the browser.
import { marked } from 'marked';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import type { Locale } from '@/i18n/routes';

const isoDate = z.union([z.string(), z.date()]).transform((v) => (v instanceof Date ? v : new Date(`${v}T00:00:00Z`)));

const source = z.strictObject({
  title: z.string(),
  publisher: z.string(),
  url: z.url(),
  accessed: isoDate,
  updated: isoDate.optional(),
});

export const frontMatterSchema = z.strictObject({
  title: z.string().max(120),
  description: z.string().max(200),
  lang: z.enum(['en', 'tr']),
  translationKey: z.string(),
  status: z.enum(['draft', 'published']),
  published: isoDate,
  lastReviewed: isoDate,
  authors: z.array(z.string()).min(1),
  sources: z.array(source).default([]),
});

export type FrontMatter = z.infer<typeof frontMatterSchema>;
export interface Article {
  slug: string;
  meta: FrontMatter;
  html: string;
}

const files = import.meta.glob('/src/content/resources/*/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export function parseArticle(path: string, raw: string): Article {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`${path}: missing front matter`);
  const meta = frontMatterSchema.parse(parseYaml(m[1]!));
  const slug = path.split('/').pop()!.replace(/\.md$/, '');
  return { slug, meta, html: marked.parse(m[2]!, { async: false }) };
}

/** Published articles in one language, newest first. Drafts are never returned. An article lives in the
 * folder of its language (src/content/resources/<lang>/), and its file name is its slug. */
export function publishedArticles(lang: Locale = 'en'): Article[] {
  return Object.entries(files)
    .map(([path, raw]) => parseArticle(path, raw))
    .filter((a) => a.meta.status === 'published' && a.meta.lang === lang)
    .sort((a, b) => b.meta.published.getTime() - a.meta.published.getTime());
}

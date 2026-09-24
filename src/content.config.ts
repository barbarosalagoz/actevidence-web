import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const source = z.object({
  title: z.string(),
  publisher: z.string(),
  url: z.url(),
  /** Date the source was last checked by us (YYYY-MM-DD). */
  accessed: z.coerce.date(),
  /** Date the source page states it was last updated, if it states one. */
  updated: z.coerce.date().optional(),
});

const resources = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/resources' }),
  schema: z.object({
    title: z.string().max(120),
    description: z.string().max(200),
    lang: z.enum(['en']),
    /** Shared across translations of the same article. */
    translationKey: z.string(),
    /** Drafts never build. */
    status: z.enum(['draft', 'published']),
    published: z.coerce.date(),
    lastReviewed: z.coerce.date(),
    authors: z.array(z.string()).min(1),
    sources: z.array(source).default([]),
  }),
});

export const collections = { resources };

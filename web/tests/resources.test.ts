import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseArticle } from '@/lib/resources';

const dir = new URL('../src/content/resources/en/', import.meta.url);
const articles = readdirSync(dir)
  .filter((f) => f.endsWith('.md'))
  .map((f) => parseArticle(`/src/content/resources/en/${f}`, readFileSync(new URL(f, dir), 'utf8')));

describe('resources', () => {
  it('every article passes the front-matter schema', () => {
    expect(articles.length).toBeGreaterThanOrEqual(2);
  });
  it('published articles cite only official Commission sources, with access dates', () => {
    for (const a of articles.filter((x) => x.meta.status === 'published')) {
      expect(a.meta.sources.length).toBeGreaterThan(0);
      for (const src of a.meta.sources) {
        expect(src.url).toMatch(/^https:\/\/(ai-act-service-desk|digital-strategy)\.ec\.europa\.eu\//);
        expect(src.accessed.getTime()).toBeLessThanOrEqual(a.meta.lastReviewed.getTime());
      }
    }
  });
  it('the co-authored slot stays a draft until it is complete', () => {
    expect(articles.find((a) => a.slug === 'co-authored-article')?.meta.status).toBe('draft');
  });
  it('rendered article HTML contains no inline styles or scripts', () => {
    for (const a of articles) expect(a.html).not.toMatch(/<script|<style|\sstyle=/i);
  });
});

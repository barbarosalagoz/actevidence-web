import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isCleared, parseFaq, pendingReviews } from '../scripts/assistant-knowledge.mjs';
import { ASSISTANT_EMAIL, strings } from '@/assistant/strings';

const KNOWLEDGE = readFileSync(new URL('../../content/assistant/knowledge.md', import.meta.url), 'utf8');

describe('assistant knowledge file', () => {
  const faq = parseFaq(KNOWLEDGE);

  it('has about fifteen FAQ entries with unique ids', () => {
    expect(faq.length).toBeGreaterThanOrEqual(12);
    const ids = faq.map((e) => e.id);
    expect(ids.every((id) => /^[a-z0-9-]+$/.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('starts with every entry unreviewed, and the Article 50 entries flagged for counsel', () => {
    expect(faq.filter(isCleared)).toEqual([]);
    expect(pendingReviews(faq)).toHaveLength(faq.length);
    for (const id of ['article-50-overview', 'article-50-timing', 'provider-deployer', 'no-verdicts']) {
      const entry = faq.find((e) => e.id === id);
      expect(entry?.legalReviewRequired, id).toBe(true);
    }
  });

  it('clears an entry only with owner name and date, and counsel date where required', () => {
    const md = [
      '<!-- comment -->',
      '## FAQ',
      '### Q1',
      '- id: a',
      '- reviewed: true',
      '- reviewer: Owner',
      '- reviewed_on: 2026-10-01',
      '- legal_review: required',
      '- legal_reviewed_on:',
      '',
      '### Q2',
      '- id: b',
      '- reviewed: true',
      '- reviewer: Owner',
      '- reviewed_on: 2026-10-01',
      '- legal_review: not required',
      '- legal_reviewed_on:',
      '',
      '### Q3',
      '- id: c',
      '- reviewed: true',
      '- reviewer:',
      '- reviewed_on: 2026-10-01',
      '- legal_review: not required',
      '',
    ].join('\n');
    const entries = parseFaq(md);
    expect(entries.map((e) => [e.id, isCleared(e)])).toEqual([
      ['a', false],
      ['b', true],
      ['c', false],
    ]);
    expect(pendingReviews(entries)).toEqual(['a: legal review (Av. Elif Özel Yücetürk)', 'c: owner review']);
  });

  it('points out-of-scope questions to the contact address, and states the published price', () => {
    expect(KNOWLEDGE).toContain(ASSISTANT_EMAIL);
    expect(KNOWLEDGE).toContain('€490');
    expect(KNOWLEDGE).toContain('subject to scope confirmation');
  });
});

describe('assistant disclosure strings', () => {
  it('uses the page language and says it is an AI before anything else', () => {
    const en = strings('en');
    expect(strings('en-GB')).toBe(en);
    expect(strings(undefined)).toBe(en);
    expect(en.label).toBe('AI assistant');
    expect(en.greeting).toMatch(/I’m an AI, not a person/);
    expect(en.greeting).toMatch(/can’t give legal advice/);
    expect(en.greeting).toMatch(/don’t share personal or confidential information/);
  });

  it('sends every dead end to the contact address', () => {
    const en = strings('en');
    for (const text of [en.unavailable, en.blocked, en.refused, en.failed, en.limit, en.noScript]) {
      expect(text).toContain(ASSISTANT_EMAIL);
    }
    expect(en.unavailable).toBe(`The assistant is unavailable today. Please email ${ASSISTANT_EMAIL}.`);
  });
});

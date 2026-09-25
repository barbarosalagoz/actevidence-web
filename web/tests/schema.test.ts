import { describe, expect, it } from 'vitest';
import { cleanText, normaliseUrl, validateReviewRequest } from '@/lib/form/schema';

const valid = {
  topic: 'review',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  company: 'Example Ltd',
  website: 'example.com',
  system: 'Help-centre chat assistant',
  touchpoint: 'Website chat and mobile app',
  markets: 'EU',
  message: 'Please review the first-message disclosure.',
  consent: true,
};

describe('validateReviewRequest', () => {
  it('accepts a complete review request and normalises the website', () => {
    const r = validateReviewRequest(valid);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.website).toBe('https://example.com/');
  });

  it('requires review-only fields for reviews but not for workshops', () => {
    const minimal = { ...valid, website: '', system: '', touchpoint: '', markets: '' };
    const review = validateReviewRequest(minimal);
    expect(review.ok).toBe(false);
    if (!review.ok) expect(Object.keys(review.errors).sort()).toEqual(['markets', 'system', 'touchpoint', 'website']);
    expect(validateReviewRequest({ ...minimal, topic: 'workshop' }).ok).toBe(true);
  });

  it('rejects unknown topics, bad emails, bad URLs and missing consent', () => {
    const r = validateReviewRequest({
      ...valid,
      topic: 'audit',
      email: 'not-an-email',
      website: 'javascript:alert(1)',
      consent: false,
    });
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.errors).toEqual({
        topic: 'invalid_choice',
        email: 'invalid_email',
        website: 'invalid_url',
        consent: 'consent_required',
      });
  });

  it('enforces length limits', () => {
    const r = validateReviewRequest({ ...valid, name: 'A', message: 'x'.repeat(2001) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toMatchObject({ name: 'too_short', message: 'too_long' });
  });

  it('treats non-string values as empty', () => {
    const r = validateReviewRequest({ ...valid, name: { $gt: '' }, company: ['x'] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toMatchObject({ name: 'required', company: 'required' });
  });
});

describe('cleanText', () => {
  it('strips control, zero-width and bidi override characters', () => {
    expect(cleanText('a\u0000b\u200Bc\u202Ed')).toBe('abcd');
  });
  it('collapses whitespace on single-line fields and keeps paragraphs on multi-line ones', () => {
    expect(cleanText('  a \n\t b  ')).toBe('a b');
    expect(cleanText('line 1\r\n\r\n\r\n\r\nline 2', true)).toBe('line 1\n\nline 2');
  });
});

describe('normaliseUrl', () => {
  it('only allows http(s) URLs with a real hostname and no credentials', () => {
    expect(normaliseUrl('https://example.com/a')).toBe('https://example.com/a');
    expect(normaliseUrl('ftp://example.com')).toBeNull();
    expect(normaliseUrl('localhost')).toBeNull();
    expect(normaliseUrl('https://user:pw@example.com')).toBeNull();
  });
});

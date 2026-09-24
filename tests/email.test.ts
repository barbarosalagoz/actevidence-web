import { describe, expect, it } from 'vitest';
import { composeLeadEmail, headerSafe } from '@/lib/form/email';

const data = {
  topic: 'review' as const,
  name: 'Ada',
  email: 'ada@example.com',
  company: 'Evil\r\nBcc: victim@example.com',
  website: 'https://example.com/',
  system: 'Chat',
  touchpoint: 'Web',
  markets: 'EU',
  message: '<b>hello</b>',
  consent: true as const,
};

describe('lead email', () => {
  it('keeps header values on a single line', () => {
    const m = composeLeadEmail(data, { receivedAt: new Date('2026-09-24T10:00:00Z'), requestId: 'req-1' });
    expect(m.subject).not.toMatch(/[\r\n]/);
    expect(m.subject).toContain('[ActEvidence] Article 50 review');
    expect(headerSafe('a\nb\rc')).toBe('a b c');
  });
  it('is plain text and sets reply-to to the requester', () => {
    const m = composeLeadEmail(data, { receivedAt: new Date('2026-09-24T10:00:00Z'), requestId: 'req-1' });
    expect(m.text).toContain('<b>hello</b>');
    expect(m.text).toContain('Request ID: req-1');
    expect(m.replyTo).toEqual({ name: 'Ada', email: 'ada@example.com' });
  });
});

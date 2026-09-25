import { describe, expect, it } from 'vitest';
import { apiOrigin, contactCsp, parseCsp } from '../scripts/csp.mjs';

const BASE =
  "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; frame-src 'none'; object-src 'none'";

describe('contact page CSP', () => {
  it('adds only the API origin and Turnstile', () => {
    const csp = parseCsp(contactCsp(BASE, 'https://api.actevidence.tech'));
    expect(csp.get('connect-src')).toEqual(["'self'", 'https://api.actevidence.tech']);
    expect(csp.get('script-src')).toEqual(["'self'", 'https://challenges.cloudflare.com']);
    expect(csp.get('frame-src')).toEqual(['https://challenges.cloudflare.com']);
    expect(csp.get('style-src')).toEqual(["'self'"]);
    expect(csp.get('frame-ancestors')).toEqual(["'none'"]);
    expect(contactCsp(BASE, 'https://api.actevidence.tech')).not.toMatch(/unsafe/);
  });
  it('requires an https origin-only API base in production', () => {
    expect(apiOrigin('https://api.actevidence.tech', true)).toBe('https://api.actevidence.tech');
    expect(() => apiOrigin('http://api.actevidence.tech', true)).toThrow();
    expect(() => apiOrigin('https://api.actevidence.tech/v1', true)).toThrow();
    expect(apiOrigin('http://127.0.0.1:8080', false)).toBe('http://127.0.0.1:8080');
  });
});

import { describe, expect, it, vi } from 'vitest';
import { type FormDeps, handleReviewRequest, missingConfig } from '@/lib/form/handler';
import { issueTicket } from '@/lib/form/ticket';

const ORIGIN = 'https://actevidence.tech';
const URL_ = `${ORIGIN}/api/review-request/`;
const NOW = 1_790_000_000_000;
const SECRET = 's'.repeat(40);

const fields = {
  topic: 'review',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  company: 'Example Ltd',
  website: 'example.com',
  system: 'Chat assistant',
  touchpoint: 'Website',
  markets: 'EU',
  message: 'Please review our chat assistant.',
  consent: true,
  fax: '',
};

const configuredEnv = {
  TURNSTILE_SITE_KEY: 'site-key',
  TURNSTILE_SECRET_KEY: 'secret-key',
  FORM_SIGNING_SECRET: SECRET,
  LEAD_TO_EMAIL: 'leads@example.com',
  LEAD_FROM_EMAIL: 'forms@actevidence.tech',
};

function turnstileFetch(outcome: Record<string, unknown>, ok = true) {
  return vi.fn(
    async () => new Response(JSON.stringify(outcome), { status: ok ? 200 : 500 }),
  ) as unknown as typeof fetch;
}

function deps(overrides: Partial<FormDeps> = {}): FormDeps {
  return {
    env: configuredEnv,
    email: { send: vi.fn(async () => ({ messageId: 'm1' })) },
    rateLimiter: { limit: vi.fn(async () => ({ success: true })) },
    fetchImpl: turnstileFetch({ success: true, action: 'review_request', hostname: 'actevidence.tech' }),
    now: () => NOW,
    ...overrides,
  };
}

async function post(body: unknown, d: FormDeps, headers: Record<string, string> = {}) {
  const res = await handleReviewRequest(
    new Request(URL_, {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.7', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    d,
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown>, res };
}

async function issuedTicket(d: FormDeps): Promise<string> {
  const res = await handleReviewRequest(new Request(URL_), { ...d, now: () => NOW - 10_000 });
  return ((await res.json()) as { ticket: string }).ticket;
}

async function validBody(secret = SECRET) {
  return { ...fields, ticket: await issueTicket(secret, NOW - 10_000), turnstileToken: 'token-1234567890' };
}

describe('GET', () => {
  it('reports not configured and hides the site key when secrets are missing', async () => {
    const res = await handleReviewRequest(new Request(URL_), { env: {}, now: () => NOW });
    const body = (await res.json()) as { ticket: unknown };
    expect(body).toMatchObject({ configured: false, siteKey: null });
    expect(typeof body.ticket).toBe('string');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
  });
  it('returns the public site key when fully configured', async () => {
    const res = await handleReviewRequest(new Request(URL_), deps());
    expect(await res.json()).toMatchObject({ configured: true, siteKey: 'site-key' });
  });
});

describe('POST guards', () => {
  it('rejects other methods', async () => {
    const res = await handleReviewRequest(new Request(URL_, { method: 'PUT' }), deps());
    expect(res.status).toBe(405);
  });
  it('rejects cross-origin and missing-origin requests', async () => {
    expect((await post(await validBody(), deps(), { Origin: 'https://evil.example' })).status).toBe(403);
    const noOrigin = await handleReviewRequest(
      new Request(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
      deps(),
    );
    expect(noOrigin.status).toBe(403);
  });
  it('rejects non-JSON, oversized and malformed bodies', async () => {
    expect((await post('a=b', deps(), { 'Content-Type': 'application/x-www-form-urlencoded' })).status).toBe(415);
    expect((await post({ message: 'x'.repeat(20_000) }, deps())).status).toBe(413);
    expect((await post('{not json', deps())).status).toBe(400);
    expect((await post('[1,2]', deps())).status).toBe(400);
  });
  it('rate limits per IP', async () => {
    const limiter = { limit: vi.fn(async () => ({ success: false })) };
    const r = await post(await validBody(), deps({ rateLimiter: limiter }));
    expect(r.status).toBe(429);
    expect(r.body.status).toBe('rate_limited');
    expect(limiter.limit).toHaveBeenCalledWith({ key: 'review-request:203.0.113.7' });
  });
  it('rejects filled honeypots without sending', async () => {
    const d = deps();
    const r = await post({ ...(await validBody()), fax: '+1 555' }, d);
    expect(r.status).toBe(400);
    expect(d.email!.send).not.toHaveBeenCalled();
  });
  it('rejects submissions faster than the minimum dwell time', async () => {
    const r = await post({ ...fields, ticket: await issueTicket(SECRET, NOW - 500) }, deps());
    expect(r.body.status).toBe('too_fast');
  });
  it('rejects forged tickets', async () => {
    const r = await post({ ...fields, ticket: await issueTicket('x'.repeat(40), NOW - 10_000) }, deps());
    expect(r.body.status).toBe('verification_failed');
  });
  it('returns field errors for invalid input', async () => {
    const r = await post({ ...(await validBody()), email: 'nope', consent: false }, deps());
    expect(r.status).toBe(422);
    expect(r.body).toEqual({ status: 'invalid', errors: { email: 'invalid_email', consent: 'consent_required' } });
  });
});

describe('not configured mode', () => {
  it('validates fully, then reports not_configured without sending anything', async () => {
    const send = vi.fn();
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const log = vi.fn();
    const d: FormDeps = { env: {}, email: { send }, fetchImpl, now: () => NOW, log };
    const ticket = await issuedTicket(d);
    const r = await post({ ...fields, ticket }, d);
    expect(r.status).toBe(503);
    expect(r.body).toEqual({ status: 'not_configured' });
    expect(send).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith('not_configured', expect.objectContaining({ missing: expect.any(Array) }));
  });
  it('still reports field errors while not configured', async () => {
    const d: FormDeps = { env: {}, now: () => NOW };
    const ticket = await issuedTicket(d);
    expect((await post({ ...fields, name: '', ticket }, d)).status).toBe(422);
  });
  it('lists missing settings by name only', () => {
    expect(missingConfig({ env: { ...configuredEnv, FORM_SIGNING_SECRET: 'short' } })).toEqual([
      'FORM_SIGNING_SECRET',
      'EMAIL (send_email binding)',
    ]);
  });
});

describe('configured delivery', () => {
  it('verifies Turnstile and sends a plain-text email', async () => {
    const d = deps();
    const r = await post(await validBody(), d);
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('sent');
    const message = vi.mocked(d.email!.send).mock.calls[0]![0] as unknown as Record<string, unknown>;
    expect(message).toMatchObject({
      to: 'leads@example.com',
      from: { email: 'forms@actevidence.tech' },
      replyTo: { email: 'ada@example.com' },
    });
    expect(message).not.toHaveProperty('html');
  });
  it('fails closed on Turnstile rejection, wrong action or wrong hostname', async () => {
    for (const outcome of [
      { success: false },
      { success: true, action: 'other', hostname: 'actevidence.tech' },
      { success: true, action: 'review_request', hostname: 'evil.example' },
    ]) {
      const d = deps({ fetchImpl: turnstileFetch(outcome) });
      const r = await post(await validBody(), d);
      expect(r.status).toBe(403);
      expect(d.email!.send).not.toHaveBeenCalled();
    }
  });
  it('accepts hostnames from TURNSTILE_ALLOWED_HOSTNAMES when set', async () => {
    const d = deps({
      env: { ...configuredEnv, TURNSTILE_ALLOWED_HOSTNAMES: 'www.actevidence.tech, preview.example' },
      fetchImpl: turnstileFetch({ success: true, action: 'review_request', hostname: 'preview.example' }),
    });
    expect((await post(await validBody(), d)).body.status).toBe('sent');
    const strict = deps({ env: { ...configuredEnv, TURNSTILE_ALLOWED_HOSTNAMES: 'www.actevidence.tech' } });
    expect((await post(await validBody(), strict)).status).toBe(403);
  });
  it('rejects a missing Turnstile token without calling siteverify', async () => {
    const d = deps();
    const r = await post({ ...(await validBody()), turnstileToken: undefined }, d);
    expect(r.status).toBe(403);
    expect(d.fetchImpl).not.toHaveBeenCalled();
  });
  it('reports failure (never success) when Turnstile or email delivery is unavailable', async () => {
    const down = await post(await validBody(), deps({ fetchImpl: turnstileFetch({}, false) }));
    expect(down.body.status).toBe('failed');

    const log = vi.fn();
    const failing = deps({
      email: { send: vi.fn(async () => Promise.reject({ code: 'E_SENDER_NOT_VERIFIED' })) },
      log,
    });
    const r = await post(await validBody(), failing);
    expect(r.status).toBe(502);
    expect(r.body.status).toBe('failed');
    expect(log).toHaveBeenCalledWith('delivery_failed', expect.objectContaining({ code: 'E_SENDER_NOT_VERIFIED' }));
    expect(JSON.stringify(log.mock.calls)).not.toContain('ada@example.com');
  });
});

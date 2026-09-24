// Server-side Cloudflare Turnstile verification. Fails closed.

export const TURNSTILE_ACTION = 'review_request';
const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export type TurnstileResult = 'ok' | 'rejected' | 'unavailable';

export async function verifyTurnstile(opts: {
  secret: string;
  token: unknown;
  remoteIp: string | null;
  expectedHostnames: string[];
  fetchImpl?: typeof fetch;
}): Promise<TurnstileResult> {
  const { secret, token, remoteIp, expectedHostnames, fetchImpl = fetch } = opts;
  if (typeof token !== 'string' || token.length < 10 || token.length > 2048) return 'rejected';

  const body = new FormData();
  body.set('secret', secret);
  body.set('response', token);
  if (remoteIp) body.set('remoteip', remoteIp);
  body.set('idempotency_key', crypto.randomUUID());

  let outcome: { success?: boolean; action?: string; hostname?: string };
  try {
    const res = await fetchImpl(SITEVERIFY_URL, { method: 'POST', body, signal: AbortSignal.timeout(5_000) });
    if (!res.ok) return 'unavailable';
    outcome = await res.json();
  } catch {
    return 'unavailable';
  }
  if (outcome.success !== true) return 'rejected';
  if (outcome.action !== TURNSTILE_ACTION) return 'rejected';
  if (!outcome.hostname || !expectedHostnames.includes(outcome.hostname)) return 'rejected';
  return 'ok';
}

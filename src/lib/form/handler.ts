// Review-request endpoint logic. Dependencies are injected so every branch is unit-testable.
//
// Order of checks on POST: method → origin → content type → body size → JSON → rate limit →
// honeypot → signed dwell ticket → field validation → configuration → Turnstile → delivery.
// Validation runs before the configuration check so the form behaves fully in "not configured" mode;
// in that mode nothing is ever sent or stored, and the response says so.
import { json } from '@/lib/http';
import { composeLeadEmail } from './email';
import { validateReviewRequest } from './schema';
import { checkTicket, issueTicket } from './ticket';
import { TURNSTILE_ACTION, verifyTurnstile } from './turnstile';

export const MAX_BODY_BYTES = 16 * 1024;
export const HONEYPOT_FIELD = 'fax';
/** Used only while the form is not configured, when nothing can be delivered. */
const UNCONFIGURED_SIGNING_KEY = 'actevidence-unconfigured-form-not-for-delivery';

export interface FormEnv {
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  FORM_SIGNING_SECRET?: string;
  LEAD_TO_EMAIL?: string;
  LEAD_FROM_EMAIL?: string;
  /** Optional comma-separated hostnames accepted from Turnstile. Defaults to the request's hostname. */
  TURNSTILE_ALLOWED_HOSTNAMES?: string;
}

export interface FormDeps {
  env: FormEnv;
  email?: SendEmailBinding;
  rateLimiter?: RateLimitBinding;
  fetchImpl?: typeof fetch;
  now?: () => number;
  log?: (event: string, detail?: Record<string, unknown>) => void;
}

export type SubmitStatus =
  'sent' | 'invalid' | 'not_configured' | 'rate_limited' | 'too_fast' | 'verification_failed' | 'rejected' | 'failed';

/** Names (never values) of settings still missing for real delivery. */
export function missingConfig(deps: Pick<FormDeps, 'env' | 'email'>): string[] {
  const { env } = deps;
  const missing: string[] = [];
  if (!env.TURNSTILE_SITE_KEY) missing.push('TURNSTILE_SITE_KEY');
  if (!env.TURNSTILE_SECRET_KEY) missing.push('TURNSTILE_SECRET_KEY');
  if (!env.FORM_SIGNING_SECRET || env.FORM_SIGNING_SECRET.length < 32) missing.push('FORM_SIGNING_SECRET');
  if (!env.LEAD_TO_EMAIL) missing.push('LEAD_TO_EMAIL');
  if (!env.LEAD_FROM_EMAIL) missing.push('LEAD_FROM_EMAIL');
  if (!deps.email) missing.push('EMAIL (send_email binding)');
  return missing;
}

function allowedHostnames(env: FormEnv, url: URL): string[] {
  const list = (env.TURNSTILE_ALLOWED_HOSTNAMES ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return list.length ? list : [url.hostname];
}

export async function handleReviewRequest(request: Request, deps: FormDeps): Promise<Response> {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? (() => {});
  const missing = missingConfig(deps);
  const configured = missing.length === 0;
  const signingKey = configured ? deps.env.FORM_SIGNING_SECRET! : UNCONFIGURED_SIGNING_KEY;

  if (request.method === 'GET') {
    return json({
      configured,
      siteKey: configured ? deps.env.TURNSTILE_SITE_KEY : null,
      action: TURNSTILE_ACTION,
      ticket: await issueTicket(signingKey, now()),
    });
  }
  if (request.method !== 'POST') return json({ status: 'rejected' }, 405, { Allow: 'GET, POST' });

  const url = new URL(request.url);
  if (request.headers.get('Origin') !== url.origin) return json({ status: 'rejected' }, 403);
  if (!(request.headers.get('Content-Type') ?? '').toLowerCase().startsWith('application/json')) {
    return json({ status: 'rejected' }, 415);
  }
  const declared = Number(request.headers.get('Content-Length') ?? '0');
  if (declared > MAX_BODY_BYTES) return json({ status: 'rejected' }, 413);
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return json({ status: 'rejected' }, 413);

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ status: 'rejected' }, 400);
  }

  const ip = request.headers.get('CF-Connecting-IP');
  if (deps.rateLimiter) {
    const { success } = await deps.rateLimiter.limit({ key: `review-request:${ip ?? 'unknown'}` });
    if (!success) return json({ status: 'rate_limited' satisfies SubmitStatus }, 429, { 'Retry-After': '60' });
  }

  if (typeof body[HONEYPOT_FIELD] === 'string' && body[HONEYPOT_FIELD] !== '') {
    log('honeypot');
    return json({ status: 'rejected' satisfies SubmitStatus }, 400);
  }

  const ticket = await checkTicket(signingKey, body.ticket, now());
  if (ticket === 'too_fast') return json({ status: 'too_fast' satisfies SubmitStatus }, 400);
  if (ticket !== 'ok') return json({ status: 'verification_failed' satisfies SubmitStatus }, 400);

  const result = validateReviewRequest(body);
  if (!result.ok) return json({ status: 'invalid' satisfies SubmitStatus, errors: result.errors }, 422);

  if (!configured) {
    log('not_configured', { missing });
    return json({ status: 'not_configured' satisfies SubmitStatus }, 503);
  }

  const turnstile = await verifyTurnstile({
    secret: deps.env.TURNSTILE_SECRET_KEY!,
    token: body.turnstileToken,
    remoteIp: ip,
    expectedHostnames: allowedHostnames(deps.env, url),
    ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}),
  });
  if (turnstile === 'rejected') return json({ status: 'verification_failed' satisfies SubmitStatus }, 403);
  if (turnstile === 'unavailable') {
    log('turnstile_unavailable');
    return json({ status: 'failed' satisfies SubmitStatus }, 503);
  }

  const requestId = crypto.randomUUID();
  const message = composeLeadEmail(result.data, { receivedAt: new Date(now()), requestId });
  try {
    await deps.email!.send({
      from: { name: 'ActEvidence website', email: deps.env.LEAD_FROM_EMAIL! },
      to: deps.env.LEAD_TO_EMAIL!,
      replyTo: message.replyTo,
      subject: message.subject,
      text: message.text,
    });
  } catch (error) {
    // Log the error code only; never the submitted content.
    log('delivery_failed', { requestId, code: (error as { code?: string })?.code ?? 'unknown' });
    return json({ status: 'failed' satisfies SubmitStatus }, 502);
  }
  log('sent', { requestId });
  return json({ status: 'sent' satisfies SubmitStatus, requestId });
}

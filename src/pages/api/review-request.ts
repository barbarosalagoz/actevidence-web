// The only on-demand route. Everything else on the site is prerendered static HTML.
import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { handleReviewRequest, type FormEnv } from '@/lib/form/handler';

export const prerender = false;

const handler: APIRoute = ({ request }) => {
  const e = env as FormEnv & { EMAIL?: SendEmailBinding; FORM_RATE_LIMITER?: RateLimitBinding };
  return handleReviewRequest(request, {
    env: e,
    ...(e.EMAIL ? { email: e.EMAIL } : {}),
    ...(e.FORM_RATE_LIMITER ? { rateLimiter: e.FORM_RATE_LIMITER } : {}),
    log: (event, detail) => console.log(JSON.stringify({ at: 'review-request', event, ...detail })),
  });
};

export const GET = handler;
export const POST = handler;
export const ALL = handler;

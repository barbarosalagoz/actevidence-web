// Browser client for the review-request API (see api/openapi/public.json).
import type { ErrorCode, FieldName } from './schema';

export const API_BASE = (import.meta.env.PUBLIC_ENV__API_BASE ?? '').replace(/\/$/, '');

export interface FormSession {
  dwellToken: string;
  csrfToken: string;
  turnstileSiteKey: string | null;
  turnstileAction: string;
}

export type SubmitOutcome =
  | { kind: 'received'; requestId: string }
  | { kind: 'invalid'; errors: Partial<Record<FieldName, ErrorCode>> }
  | { kind: 'rate_limited' | 'too_fast' | 'verification_failed' | 'unavailable' | 'failed' };

export async function fetchFormSession(): Promise<FormSession | null> {
  try {
    const res = await fetch(`${API_BASE}/v1/form-session`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      credentials: 'omit',
    });
    return res.ok ? ((await res.json()) as FormSession) : null;
  } catch {
    return null;
  }
}

export async function submitReviewRequest(
  session: FormSession,
  payload: Record<string, unknown>,
  turnstileToken: string | null,
): Promise<SubmitOutcome> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/v1/review-requests`, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': session.csrfToken },
      body: JSON.stringify({ ...payload, dwellToken: session.dwellToken, turnstileToken }),
    });
  } catch {
    return { kind: 'failed' };
  }
  const body = (await res.json().catch(() => ({}))) as {
    status?: string;
    requestId?: string;
    errors?: Partial<Record<FieldName, ErrorCode>>;
  };
  switch (body.status) {
    case 'received':
      return { kind: 'received', requestId: body.requestId ?? '' };
    case 'invalid':
      return { kind: 'invalid', errors: body.errors ?? {} };
    case 'rate_limited':
    case 'too_fast':
    case 'verification_failed':
    case 'unavailable':
      return { kind: body.status };
    default:
      return { kind: 'failed' };
  }
}

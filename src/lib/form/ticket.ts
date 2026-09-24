// A signed "form opened at" timestamp. The server issues it when the visitor starts filling in the form
// and checks it on submit, so the minimum dwell time cannot be faked by the client.

export const MIN_DWELL_MS = 3_000;
export const MAX_TICKET_AGE_MS = 2 * 60 * 60 * 1000;

const encoder = new TextEncoder();

function toBase64Url(bytes: ArrayBuffer): string {
  let binary = '';
  for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  return toBase64Url(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function issueTicket(secret: string, now: number): Promise<string> {
  const issued = String(now);
  return `${issued}.${await hmac(secret, `review-request:${issued}`)}`;
}

export type TicketCheck = 'ok' | 'invalid' | 'too_fast' | 'expired';

export async function checkTicket(secret: string, ticket: unknown, now: number): Promise<TicketCheck> {
  if (typeof ticket !== 'string' || ticket.length > 200) return 'invalid';
  const [issued, signature, ...rest] = ticket.split('.');
  if (!issued || !signature || rest.length || !/^\d{10,16}$/.test(issued)) return 'invalid';
  const expected = await hmac(secret, `review-request:${issued}`);
  if (!timingSafeEqual(signature, expected)) return 'invalid';
  const age = now - Number(issued);
  if (age < MIN_DWELL_MS) return 'too_fast';
  if (age > MAX_TICKET_AGE_MS) return 'expired';
  return 'ok';
}

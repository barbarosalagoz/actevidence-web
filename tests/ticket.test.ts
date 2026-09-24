import { describe, expect, it } from 'vitest';
import { MAX_TICKET_AGE_MS, MIN_DWELL_MS, checkTicket, issueTicket } from '@/lib/form/ticket';

const SECRET = 'a'.repeat(40);

describe('signed dwell ticket', () => {
  it('accepts a ticket after the minimum dwell time', async () => {
    const t = await issueTicket(SECRET, 1_000_000_000_000);
    expect(await checkTicket(SECRET, t, 1_000_000_000_000 + MIN_DWELL_MS)).toBe('ok');
  });
  it('rejects submissions that are too fast or too old', async () => {
    const t = await issueTicket(SECRET, 1_000_000_000_000);
    expect(await checkTicket(SECRET, t, 1_000_000_000_000 + 500)).toBe('too_fast');
    expect(await checkTicket(SECRET, t, 1_000_000_000_000 + MAX_TICKET_AGE_MS + 1)).toBe('expired');
  });
  it('rejects forged, tampered or malformed tickets', async () => {
    const t = await issueTicket(SECRET, 1_000_000_000_000);
    const [, sig] = t.split('.');
    expect(await checkTicket(SECRET, `999999999999.${sig}`, 1_000_000_100_000)).toBe('invalid');
    expect(await checkTicket('b'.repeat(40), t, 1_000_000_100_000)).toBe('invalid');
    expect(await checkTicket(SECRET, 'nonsense', 1_000_000_100_000)).toBe('invalid');
    expect(await checkTicket(SECRET, 42, 1_000_000_100_000)).toBe('invalid');
  });
});

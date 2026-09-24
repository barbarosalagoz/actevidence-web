// Builds the plain-text lead notification. Text only (no HTML), so submitted content cannot inject markup.
import type { ReviewRequest } from './schema';

const TOPIC_LABELS: Record<ReviewRequest['topic'], string> = {
  review: 'Article 50 review',
  workshop: 'Team workshop',
  other: 'General enquiry',
};

/** Header-safe single line: no CR/LF, bounded length. */
export function headerSafe(value: string, max = 120): string {
  return value.replace(/[\r\n]+/g, ' ').slice(0, max);
}

export function composeLeadEmail(data: ReviewRequest, meta: { receivedAt: Date; requestId: string }) {
  const subject = headerSafe(`[ActEvidence] ${TOPIC_LABELS[data.topic]}: ${data.company}`, 150);
  const line = (label: string, value: string) => `${label}: ${value || '(not provided)'}`;
  const text = [
    `New ${TOPIC_LABELS[data.topic].toLowerCase()} request from actevidence.tech`,
    '',
    line('Name', data.name),
    line('Work email', data.email),
    line('Company', data.company),
    line('Website', data.website),
    line('AI product or system', data.system),
    line('Where users encounter it', data.touchpoint),
    line('Target markets', data.markets),
    '',
    'What they want reviewed / covered:',
    data.message,
    '',
    '---',
    `Consent to be contacted about this request: yes`,
    `Received: ${meta.receivedAt.toISOString()}`,
    `Request ID: ${meta.requestId}`,
    'Reply to this email to answer the requester directly.',
  ].join('\n');
  return { subject, text, replyTo: { name: headerSafe(data.name, 120), email: data.email } };
}

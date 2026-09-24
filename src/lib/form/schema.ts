// Shared validation for the review-request form. Runs in the browser for fast feedback and on the
// server as the source of truth. No dependencies, so it adds almost nothing to the client bundle.

export const TOPICS = ['review', 'workshop', 'other'] as const;
export type Topic = (typeof TOPICS)[number];

export type FieldName =
  'topic' | 'name' | 'email' | 'company' | 'website' | 'system' | 'touchpoint' | 'markets' | 'message' | 'consent';

export type ErrorCode =
  'required' | 'too_short' | 'too_long' | 'invalid_email' | 'invalid_url' | 'invalid_choice' | 'consent_required';

interface TextRule {
  min?: number;
  max: number;
  multiline?: boolean;
  /** Required only when the topic is "review". */
  reviewOnly?: boolean;
}

export const TEXT_RULES = {
  name: { min: 2, max: 120 },
  email: { max: 254 },
  company: { min: 1, max: 160 },
  website: { max: 300, reviewOnly: true },
  system: { max: 200, reviewOnly: true },
  touchpoint: { max: 500, multiline: true, reviewOnly: true },
  markets: { max: 200, reviewOnly: true },
  message: { min: 10, max: 2000, multiline: true },
} satisfies Record<Exclude<FieldName, 'topic' | 'consent'>, TextRule>;

export type TextField = keyof typeof TEXT_RULES;

export interface ReviewRequest {
  topic: Topic;
  name: string;
  email: string;
  company: string;
  website: string;
  system: string;
  touchpoint: string;
  markets: string;
  message: string;
  consent: true;
}

export type ValidationResult =
  { ok: true; data: ReviewRequest } | { ok: false; errors: Partial<Record<FieldName, ErrorCode>> };

// Control characters except tab and newline, plus bidi overrides and zero-width characters.
// eslint-disable-next-line no-control-regex -- stripping control characters is the point
const UNSAFE_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;

/** Normalises user text: NFC, strips unsafe characters, trims, collapses whitespace on single-line fields. */
export function cleanText(value: unknown, multiline = false): string {
  if (typeof value !== 'string') return '';
  const text = value.normalize('NFC').replace(UNSAFE_CHARS, '').replace(/\r\n?/g, '\n');
  if (multiline)
    return text
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  return text.replace(/\s+/g, ' ').trim();
}

/** Accepts "example.com" or a full http(s) URL; returns a normalised URL or null. */
export function normaliseUrl(value: string): string | null {
  const candidate = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!url.hostname.includes('.') || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function isReviewOnlyRequired(field: FieldName, topic: string): boolean {
  const rule = (TEXT_RULES as Record<string, TextRule>)[field];
  return Boolean(rule?.reviewOnly) && topic === 'review';
}

export function validateReviewRequest(input: Record<string, unknown>): ValidationResult {
  const errors: Partial<Record<FieldName, ErrorCode>> = {};
  const topic = cleanText(input.topic);
  if (!topic) errors.topic = 'required';
  else if (!(TOPICS as readonly string[]).includes(topic)) errors.topic = 'invalid_choice';

  const data: Record<string, string> = {};
  for (const [field, rule] of Object.entries(TEXT_RULES) as [TextField, TextRule][]) {
    const value = cleanText(input[field], rule.multiline);
    data[field] = value;
    const required = !rule.reviewOnly || topic === 'review';
    if (!value) {
      if (required) errors[field] = 'required';
      continue;
    }
    if (value.length > rule.max) errors[field] = 'too_long';
    else if (rule.min && value.length < rule.min) errors[field] = 'too_short';
  }

  if (data.email && !errors.email && !EMAIL_RE.test(data.email)) errors.email = 'invalid_email';
  if (data.website && !errors.website) {
    const url = normaliseUrl(data.website);
    if (url && url.length <= TEXT_RULES.website.max) data.website = url;
    else errors.website = 'invalid_url';
  }

  if (input.consent !== true && input.consent !== 'on' && input.consent !== 'true') errors.consent = 'consent_required';

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: { ...(data as Omit<ReviewRequest, 'topic' | 'consent'>), topic: topic as Topic, consent: true },
  };
}

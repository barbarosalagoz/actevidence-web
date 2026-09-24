// Minimal Worker runtime types used by the one on-demand endpoint. Wrangler's full generated types
// are not included project-wide because they replace DOM types used by the browser script.
declare module 'cloudflare:workers' {
  export const env: Record<string, unknown>;
}

interface EmailAddressLike {
  name: string;
  email: string;
}

/** Subset of Cloudflare's EmailMessageBuilder used by the lead notification. */
interface LeadEmailMessage {
  from: string | EmailAddressLike;
  to: string;
  replyTo?: string | EmailAddressLike;
  subject: string;
  text: string;
}

/** Subset of Cloudflare's SendEmail binding. */
interface SendEmailBinding {
  send(message: LeadEmailMessage): Promise<{ messageId: string }>;
}

/** Subset of Cloudflare's rate limiting binding. */
interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

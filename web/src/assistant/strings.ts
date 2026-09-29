// Everything the AI assistant says on its own (not model-generated), by page language. The page's
// <html lang> picks the set, so the disclosure is always in the page's language. The site is English
// only today; a new language adds a set here and nowhere else.

export const ASSISTANT_EMAIL = 'barbaros@actevidence.tech';

export interface AssistantStrings {
  /** The visible label that stays on the widget. */
  label: string;
  title: string;
  /** The first message: shown before anything can be typed. */
  greeting: string;
  start: string;
  starting: string;
  inputLabel: string;
  hint: string;
  send: string;
  you: string;
  howItWorks: string;
  noScript: string;
  unavailable: string;
  failed: string;
  blocked: string;
  refused: string;
  expired: string;
  limit: string;
  tooFast: string;
  tooManyChats: string;
  checkNote: string;
  checkWait: string;
  checkFailed: string;
  typeFirst: string;
  tooLong: string;
  charactersLeft: (n: number) => string;
}

const en: AssistantStrings = {
  label: 'AI assistant',
  title: 'ActEvidence AI assistant',
  greeting:
    'Hi, I’m ActEvidence’s AI assistant. I’m an AI, not a person. I can answer questions about ActEvidence’s services, process and pricing, and the basics of Article 50, from a reviewed set of answers. I can’t give legal advice or tell you whether you comply with the law. Please don’t share personal or confidential information.',
  start: 'Start the assistant',
  starting: 'Starting the assistant…',
  inputLabel: 'Your question',
  hint: 'Don’t share personal or confidential information. Answers can contain mistakes.',
  send: 'Send',
  you: 'You',
  howItWorks: 'How our AI assistant works and what happens to your messages',
  noScript: `The assistant needs JavaScript. You can also email ${ASSISTANT_EMAIL}.`,
  unavailable: `The assistant is unavailable today. Please email ${ASSISTANT_EMAIL}.`,
  failed: `Sorry, I couldn’t answer that just now. Please try again, or email ${ASSISTANT_EMAIL}.`,
  blocked: `I can’t help with that. Please email ${ASSISTANT_EMAIL}.`,
  refused: `I can’t help with that here. For questions about your case, please email ${ASSISTANT_EMAIL}.`,
  expired: 'This chat has expired. Please send your question again to start a new one.',
  limit: `This conversation has reached its limit. For more help, please email ${ASSISTANT_EMAIL}.`,
  tooFast: 'You’re sending messages too quickly. Please wait a minute.',
  tooManyChats: 'Too many new chats from your connection. Please try again later.',
  checkNote: 'A quick security check runs before your first message.',
  checkWait: 'Please wait for the security check to finish, then send again.',
  checkFailed: 'The security check didn’t pass. Please try again.',
  typeFirst: 'Type a question first.',
  tooLong: 'Your message is too long.',
  charactersLeft: (n) => `${n} characters left`,
};

const byLanguage: Record<string, AssistantStrings> = { en };

/** The strings for a page language ("en", "en-GB", ...); English when the language has no set. */
export function strings(lang: string | null | undefined): AssistantStrings {
  const primary = (lang ?? '').toLowerCase().split('-')[0] ?? '';
  return byLanguage[primary] ?? en;
}

import { pageTitle } from '@/lib/meta';

// Built only with PUBLIC_ENV__ASSISTANT=1: otherwise vite.config.ts tells Vike to ignore pages/assistant/,
// so the site has no trace of the assistant.
export default {
  title: pageTitle('AI assistant'),
  description:
    'Ask ActEvidence’s AI assistant about our Article 50 reviews, workshops and pricing. It is an AI, not a person, and cannot give legal advice.',
};

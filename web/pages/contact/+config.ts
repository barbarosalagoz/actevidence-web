import { contact } from '@/i18n/en/contact';
import { pageTitle } from '@/lib/meta';

// Same flag as src/config/features.ts; config files run in Node, so they read process.env.
const formEnabled = process.env.PUBLIC_ENV__CONTACT_FORM === '1';

export default {
  title: pageTitle(contact.meta.title),
  description: formEnabled ? contact.meta.description : contact.meta.emailDescription,
  // With the form, the only hydrated page: it needs client-side JavaScript. Without it, HTML only.
  ...(formEnabled ? { meta: { Page: { env: { server: true, client: true } } } } : {}),
};

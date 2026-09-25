import { contact } from '@/i18n/en/contact';
import { pageTitle } from '@/lib/meta';

export default {
  title: pageTitle(contact.meta.title),
  description: contact.meta.description,
  // The only hydrated page: the form needs client-side JavaScript.
  meta: { Page: { env: { server: true, client: true } } },
};

import { contact } from '@/i18n/en/contact';
import { pageTitle } from '@/lib/meta';

export default {
  title: pageTitle(contact.thanks.meta.title),
  description: contact.thanks.meta.description,
  noindex: true,
  // Inherits hydration from /contact/; this page needs none.
  meta: { Page: { env: { server: true, client: false } } },
};

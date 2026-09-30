import { contact } from '@/i18n/tr/contact';
import { pageTitle } from '@/lib/meta';

// The Turkish page is always the HTML-only "Email us" page: the request form is English-only for now, so
// this config never opts in to client-side JavaScript, whatever PUBLIC_ENV__CONTACT_FORM says.
export default { title: pageTitle(contact.meta.title), description: contact.meta.emailDescription };

import { pageTitle } from '@/lib/meta';
import { wording } from '@/verify/wording';

// Built only with PUBLIC_ENV__VERIFY=1 (vite.config.ts); then the one page besides /contact/ that hydrates:
// the checks run in the visitor's browser.
export default {
  title: pageTitle(wording.title),
  description: wording.intro,
  noindex: true,
  meta: { Page: { env: { server: true, client: true } } },
};

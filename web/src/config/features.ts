// Build-time feature flags. Set PUBLIC_ENV__CONTACT_FORM=1 to bring back the request form once the API is
// live; unset, /contact/ is an HTML-only "Email us" page. Vike config files read the same variable from
// process.env (see pages/contact/+config.ts).
export const contactFormEnabled = import.meta.env.PUBLIC_ENV__CONTACT_FORM === '1';

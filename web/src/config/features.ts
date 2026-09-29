// Build-time feature flags. Set PUBLIC_ENV__CONTACT_FORM=1 to bring back the request form once the API is
// live; unset, /contact/ is an HTML-only "Email us" page. Vike config files read the same variable from
// process.env (see pages/contact/+config.ts).
export const contactFormEnabled = import.meta.env.PUBLIC_ENV__CONTACT_FORM === '1';

// PUBLIC_ENV__VERIFY=1 builds ActEvidence Verified's public pieces: /verify/ (and /verify/<id>, rewritten to
// it), /.well-known/stellar.toml and their headers. Off by default; unset, none of it is built. It needs the
// API (docs/VERIFIED.md). Testnet only until the owner approves mainnet.
export const verifyEnabled = import.meta.env.PUBLIC_ENV__VERIFY === '1';

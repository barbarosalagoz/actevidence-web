// Build-time feature flags. Set PUBLIC_ENV__CONTACT_FORM=1 to bring back the request form once the API is
// live; unset, /contact/ is an HTML-only "Email us" page. Vike config files read the same variable from
// process.env (see pages/contact/+config.ts).
export const contactFormEnabled = import.meta.env.PUBLIC_ENV__CONTACT_FORM === '1';

// PUBLIC_ENV__ASSISTANT=1 builds the AI assistant: /assistant/, /assistant/how-it-works/, the "Ask our AI
// assistant" link and the assistant's parts of the privacy and cookies pages. Off by default; unset, the
// site has no trace of it. It needs the API (CHAT_ENABLED=true there) and a reviewed knowledge file
// (docs/DEPLOY.md, "AI assistant go-live").
export const assistantEnabled = import.meta.env.PUBLIC_ENV__ASSISTANT === '1';

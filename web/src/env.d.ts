/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API origin, e.g. https://api.actevidence.tech. Unset: the form reports "not connected". */
  readonly PUBLIC_ENV__API_BASE?: string;
  /** "1": build /contact/ with the request form (needs the API). Unset: an "Email us" block. */
  readonly PUBLIC_ENV__CONTACT_FORM?: string;
  /** "1": build the AI assistant (/assistant/ and its links). Unset: no assistant anywhere. */
  readonly PUBLIC_ENV__ASSISTANT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

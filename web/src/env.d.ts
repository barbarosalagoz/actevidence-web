/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API origin, e.g. https://api.actevidence.tech. Unset: the form reports "not connected". */
  readonly PUBLIC_ENV__API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

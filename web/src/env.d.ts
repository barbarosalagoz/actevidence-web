/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API origin, e.g. https://api.actevidence.tech. Unset: the form reports "not connected". */
  readonly PUBLIC_ENV__API_BASE?: string;
  /** "1": build /contact/ with the request form (needs the API). Unset: an "Email us" block. */
  readonly PUBLIC_ENV__CONTACT_FORM?: string;
  /** "1": build the verify page and stellar.toml (ActEvidence Verified). Unset: none of it. */
  readonly PUBLIC_ENV__VERIFY?: string;
  /** Stellar network for the verify page; only "testnet" is accepted for now. */
  readonly PUBLIC_ENV__STELLAR_NETWORK?: string;
  /** Horizon base URL for that network (the one third party the verify page asks). */
  readonly PUBLIC_ENV__HORIZON_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

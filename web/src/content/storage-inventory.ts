// Everything this website stores in a visitor's browser, as measured by e2e/storage-inventory.e2e.ts:
// every cookie, localStorage, sessionStorage, IndexedDB and Cache Storage entry, set by us or by any
// third party (Cloudflare Turnstile included), across every page, the contact form and the AI assistant.
//
// The cookies page is generated from this list, and the test fails if the browser shows anything that
// is not on it, or if an entry is not strictly necessary: a non-essential item would need a consent
// mechanism first, and the site has none because it needs none.

export type StorageKind = 'cookie' | 'localStorage' | 'sessionStorage' | 'indexedDB' | 'cacheStorage';

export interface StorageEntry {
  /** Name as shown to visitors. */
  name: string;
  /** Matches the measured name (cookie name, storage key or database name). */
  match: RegExp;
  kind: StorageKind;
  /** Cookie domain or storage origin, e.g. "challenges.cloudflare.com". */
  host: RegExp;
  setBy: string;
  purpose: string;
  duration: string;
  /** Where it appears. */
  where: string;
  strictlyNecessary: boolean;
}

/** Date of the measurement the list below reflects. */
export const measuredOn = '2026-09-25';

export const storageInventory: StorageEntry[] = [
  {
    name: 'cf.turnstile.u',
    match: /^cf\.turnstile\.u$/,
    kind: 'localStorage',
    host: /^challenges\.cloudflare\.com$/,
    setBy: 'Cloudflare (Turnstile), inside its own frame on challenges.cloudflare.com',
    purpose:
      'Used by Cloudflare’s spam check (Turnstile), which protects the contact form and the AI assistant from automated abuse. It is stored by Cloudflare’s frame, not by this website, and this website cannot read it.',
    duration: 'Browser local storage has no expiry: it stays until you clear your browser data for this site.',
    where: 'Only after you start the contact form or open the AI assistant.',
    strictlyNecessary: true,
  },
];

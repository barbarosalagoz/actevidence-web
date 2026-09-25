import vikeReact from 'vike-react/config';
import type { Config } from 'vike/types';

export default {
  extends: [vikeReact],
  prerender: true,
  trailingSlash: true,
  lang: 'en',
  image: 'https://actevidence.tech/og/actevidence-og.png',
  // HTML-only by default: pages render at build time and ship no JavaScript.
  // A page opts in to hydration by overriding this (only /contact/ does).
  meta: {
    Page: { env: { server: true, client: false } },
    ogType: { env: { server: true } },
    noindex: { env: { server: true } },
  },
  ogType: 'website',
  noindex: false,
} satisfies Config;

declare global {
  // Vike's config types are extended through this global namespace (https://vike.dev/meta#typescript).
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Vike {
    interface Config {
      ogType?: 'website' | 'article';
      noindex?: boolean;
    }
  }
}

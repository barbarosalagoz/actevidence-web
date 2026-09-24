// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import sitemap from '@astrojs/sitemap';
import placeholderGuard from './integrations/placeholder-guard.mjs';

const SITE = 'https://actevidence.tech';

// Google Fonts' standard subset ranges. latin-ext covers Turkish (ğ, ş, İ).
const LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXT =
  'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';

/** @param {string} file @param {number} weight */
const variants = (file, weight) => [
  { src: [`./src/assets/fonts/${file}-latin-${weight}-normal.woff2`], weight, style: 'normal', unicodeRange: [LATIN] },
  {
    src: [`./src/assets/fonts/${file}-latin-ext-${weight}-normal.woff2`],
    weight,
    style: 'normal',
    unicodeRange: [LATIN_EXT],
  },
];

export default defineConfig({
  site: SITE,
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory' },
  adapter: cloudflare({ imageService: 'compile' }),
  session: false,
  i18n: {
    locales: ['en'],
    defaultLocale: 'en',
    routing: { prefixDefaultLocale: false },
  },
  integrations: [
    sitemap({ filter: (page) => !page.includes('/contact/thanks/') && !page.includes('/404') }),
    placeholderGuard({ allowedPrefixes: ['/privacy/', '/cookies/', '/terms/'] }),
  ],
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Newsreader',
      cssVariable: '--font-heading',
      fallbacks: ['Georgia', 'serif'],
      options: { variants: /** @type {any} */ (variants('newsreader', 600)) },
    },
    {
      provider: fontProviders.local(),
      name: 'IBM Plex Sans',
      cssVariable: '--font-body',
      fallbacks: ['system-ui', 'sans-serif'],
      options: {
        variants: /** @type {any} */ ([400, 500, 600].flatMap((w) => variants('ibm-plex-sans', w))),
      },
    },
    {
      provider: fontProviders.local(),
      name: 'IBM Plex Mono',
      cssVariable: '--font-mono',
      fallbacks: ['ui-monospace', 'monospace'],
      options: { variants: /** @type {any} */ (variants('ibm-plex-mono', 500)) },
    },
  ],
  security: {
    csp: {
      algorithm: 'SHA-256',
      directives: [
        "default-src 'self'",
        "img-src 'self' data:",
        "font-src 'self'",
        "connect-src 'self'",
        "form-action 'self'",
        "base-uri 'self'",
        "object-src 'none'",
        "manifest-src 'self'",
        'upgrade-insecure-requests',
      ],
    },
  },
  markdown: { syntaxHighlight: false },
  devToolbar: { enabled: false },
});

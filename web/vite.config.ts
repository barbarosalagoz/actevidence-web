import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import vike from 'vike/plugin';
import { defineConfig } from 'vite';

// Pages behind a build flag are not crawled when the flag is off: no page, bundle or route of them ends up
// in the build (VIKE_CRAWL is Vike's setting for the files it crawls).
const hidden: string[] = [];
if (process.env.PUBLIC_ENV__VERIFY !== '1') hidden.push('pages/verify/**');
if (hidden.length) process.env.VIKE_CRAWL = JSON.stringify({ ignore: hidden.length === 1 ? hidden[0] : hidden });

export default defineConfig({
  plugins: [vike(), react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    // Keep every asset as a file: inlined data: URIs would complicate the CSP.
    assetsInlineLimit: 0,
  },
  css: { modules: { localsConvention: 'camelCaseOnly' } },
});

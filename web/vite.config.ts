import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import vike from 'vike/plugin';
import { defineConfig } from 'vite';

// Without PUBLIC_ENV__ASSISTANT=1, Vike does not see the AI assistant's pages at all (VIKE_CRAWL is
// Vike's setting for the files it crawls): no page, bundle or route of it ends up in the build.
if (process.env.PUBLIC_ENV__ASSISTANT !== '1') {
  process.env.VIKE_CRAWL = JSON.stringify({ ignore: 'pages/assistant/**' });
}

export default defineConfig({
  plugins: [vike(), react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    // Keep every asset as a file: inlined data: URIs would complicate the CSP.
    assetsInlineLimit: 0,
  },
  css: { modules: { localsConvention: 'camelCaseOnly' } },
});

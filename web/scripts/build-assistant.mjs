// Builds the assistant's browser code into dist/client/chat/ after `vike build`:
//   loader.js  on every page: turns the "Ask our AI assistant" link into a button (tiny, no storage)
//   chat.js    the chat window, fetched only when the visitor clicks that button
//   chat.css   its styles, imported by chat.js
// A separate library build, so the chat code never lands in a page bundle. Plain file names (no
// hashes): pages reference /chat/loader.js directly; _headers gives these files a short cache lifetime.
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const apiBase = process.env.PUBLIC_ENV__API_BASE ?? '';

await build({
  root,
  configFile: false,
  logLevel: 'warn',
  define: { __API_BASE__: JSON.stringify(apiBase) },
  build: {
    outDir: 'dist/client/chat',
    emptyOutDir: false,
    target: 'es2022',
    minify: true,
    sourcemap: false,
    assetsInlineLimit: 0,
    copyPublicDir: false,
    lib: {
      entry: { loader: 'src/assistant/loader.ts', chat: 'src/assistant/chat.ts' },
      formats: ['es'],
      fileName: (_format, name) => `${name}.js`,
      cssFileName: 'chat',
    },
  },
});
console.log('build-assistant: dist/client/chat/{loader.js, chat.js, chat.css}');

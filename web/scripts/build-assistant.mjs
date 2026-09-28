// With PUBLIC_ENV__ASSISTANT=1, builds the assistant's browser code into dist/client/chat/ after
// `vike build` (without the flag it does nothing):
//   start.js  loaded by /assistant/ only: shows "Start the assistant" and loads chat.js on the press
//   chat.js   the assistant itself (and, after the press, the security check)
// A separate library build, so the assistant never lands in a page bundle. Plain file names (no hashes):
// /assistant/ references /chat/start.js directly; _headers gives these files a short cache lifetime.
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

if (process.env.PUBLIC_ENV__ASSISTANT !== '1') {
  console.log('build-assistant: skipped (PUBLIC_ENV__ASSISTANT is not 1)');
  process.exit(0);
}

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
      entry: { start: 'src/assistant/start.ts', chat: 'src/assistant/chat.ts' },
      formats: ['es'],
      fileName: (_format, name) => `${name}.js`,
    },
  },
});
console.log('build-assistant: dist/client/chat/{start.js, chat.js}');

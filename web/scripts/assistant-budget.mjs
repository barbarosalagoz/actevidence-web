// Rules for the assistant's browser code (see src/assistant/). The loader ships on every page, so it
// must stay tiny; neither it nor the chat window may store anything in the browser: no cookies,
// localStorage, sessionStorage, IndexedDB, Cache Storage or service workers. The storage-inventory
// end-to-end test checks the same thing in a real browser.

/** Bytes of minified JavaScript allowed for /chat/loader.js. */
export const LOADER_BUDGET_BYTES = 1024;

const STORAGE_APIS = [
  /\blocalStorage\b/,
  /\bsessionStorage\b/,
  /\bindexedDB\b/,
  /\bdocument\.cookie\b/,
  /\bcookieStore\b/,
  /\bcaches\b/,
  /\bserviceWorker\b/,
  /\bopenDatabase\b/,
];

/**
 * @param {{ loader: string, chat: string }} files built JavaScript
 * @returns {{ problems: string[], loaderBytes: number, budget: number }}
 */
export function checkAssistant({ loader, chat }) {
  const problems = [];
  const loaderBytes = Buffer.byteLength(loader, 'utf8');
  if (loaderBytes > LOADER_BUDGET_BYTES) {
    problems.push(`/chat/loader.js is ${loaderBytes} bytes, over its ${LOADER_BUDGET_BYTES}-byte budget`);
  }
  if (/\bimport\s*[^(]/.test(loader.replace(/import\(/g, ''))) {
    problems.push('/chat/loader.js must not import other modules statically');
  }
  for (const [name, code] of [
    ['/chat/loader.js', loader],
    ['/chat/chat.js', chat],
  ]) {
    for (const api of STORAGE_APIS) {
      if (api.test(code)) problems.push(`${name} uses browser storage (${api.source.replaceAll('\\b', '')})`);
    }
  }
  return { problems, loaderBytes, budget: LOADER_BUDGET_BYTES };
}

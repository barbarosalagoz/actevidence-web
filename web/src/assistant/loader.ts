// The only script on HTML-only pages. It turns the "Ask our AI assistant" link into a button that loads
// the chat code (/chat/chat.js) on the first click. Without JavaScript the link opens /assistant/.
// Rules (checked in CI by scripts/assistant-budget.mjs): stays under its size budget, and stores nothing
// in the browser (no cookies, localStorage, sessionStorage, IndexedDB or caches).

interface ChatModule {
  open(opener: HTMLElement): void;
}

let chat: Promise<ChatModule> | undefined;

function launch(el: HTMLElement, fallback: string) {
  // A variable keeps the bundler from resolving the URL: the chat code is fetched at click time only.
  const url = '/chat/chat.js';
  chat ??= import(/* @vite-ignore */ url) as Promise<ChatModule>;
  chat.then(
    (m) => m.open(el),
    () => location.assign(fallback),
  );
}

for (const el of document.querySelectorAll<HTMLElement>('[data-chat-launcher]')) {
  const fallback = el.getAttribute('href') ?? '/contact/';
  el.hidden = false;
  if (el instanceof HTMLAnchorElement) {
    el.setAttribute('role', 'button');
    el.addEventListener('keydown', (e) => {
      if (e.key === ' ') {
        e.preventDefault();
        launch(el, fallback);
      }
    });
  }
  el.setAttribute('aria-haspopup', 'dialog');
  el.addEventListener('click', (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    launch(el, fallback);
  });
}

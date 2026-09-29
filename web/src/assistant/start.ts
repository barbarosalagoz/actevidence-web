// The assistant page's only script at load time. It shows the "Start the assistant" button and, when
// pressed, loads the assistant (/chat/chat.js). Nothing else runs, and nothing is stored in the browser,
// until the visitor starts it: the security check (Turnstile) is loaded by chat.js after that press.

interface ChatModule {
  start(root: HTMLElement): Promise<void>;
}

const root = document.querySelector<HTMLElement>('[data-chat-root]');
const button = root?.querySelector<HTMLButtonElement>('[data-chat-start]');

if (root && button) {
  button.hidden = false;
  button.addEventListener('click', () => {
    button.disabled = true;
    // A variable keeps the bundler from resolving the URL: the chat code is fetched on this click only.
    const url = '/chat/chat.js';
    (import(/* @vite-ignore */ url) as Promise<ChatModule>).then(
      (m) => m.start(root),
      () => {
        button.disabled = false;
      },
    );
  });
}

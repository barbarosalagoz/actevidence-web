// The AI assistant's chat window, loaded by /chat/loader.js on the first click only.
//
// Transparency first: the window's title and the first message say it is an AI assistant, not a person,
// before anything is typed; "Talk to a person" is always visible. The conversation lives in memory only
// and disappears when the tab closes: nothing is written to cookies or any browser storage. No inline
// styles or scripts, so the site's CSP holds.
// Extracted to /chat/chat.css by the library build (scripts/build-assistant.mjs) and linked at runtime.
import './chat.css';

declare const __API_BASE__: string;
const API = __API_BASE__.replace(/\/$/, '');
const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

declare global {
  interface Window {
    turnstile?: {
      render(el: HTMLElement, opts: Record<string, unknown>): string;
      reset(id?: string): void;
    };
  }
}

interface Status {
  available: boolean;
  reason?: 'disabled' | 'cap_reached';
  turnstileSiteKey: string | null;
  turnstileAction: string;
  maxMessageChars: number;
  maxTurns: number;
  paths: string[];
}

interface Message {
  role: 'user' | 'assistant';
  content: string;
  signature?: string;
}

const GREETING =
  'Hi, I’m ActEvidence’s AI assistant. I’m an AI, not a person. I answer questions using only what is published on this website. I can’t give legal advice or tell you whether you comply with the law. Please don’t share personal or confidential information.';
const UNAVAILABLE = 'The assistant isn’t available right now. You can reach a person through the contact form.';
const FAILED =
  'Sorry, I couldn’t answer that just now. Please try again, or talk to a person through the contact form.';
const BLOCKED = 'I can’t help with that. You can talk to a person through the contact form.';

/** Builds an element: el('p', { class: 'x' }, 'text', child). */
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
}

class Chat {
  private dialog: HTMLDialogElement;
  private log: HTMLDivElement;
  private list: HTMLOListElement;
  private form: HTMLFormElement;
  private input: HTMLTextAreaElement;
  private send: HTMLButtonElement;
  private counter: HTMLParagraphElement;
  private check: HTMLDivElement;
  private statusLine: HTMLParagraphElement;
  private opener: HTMLElement | null = null;
  private status: Status | null = null;
  private history: Message[] = [];
  private chatToken: string | null = null;
  private turnstileToken: string | null = null;
  private widgetId: string | null = null;
  private busy = false;

  constructor() {
    const title = el('h2', { id: 'ae-chat-title', class: 'ae-chat__title' }, 'ActEvidence AI assistant');
    const disclosure = el(
      'p',
      { id: 'ae-chat-disclosure', class: 'ae-chat__disclosure' },
      'You are chatting with an AI assistant, not a person.',
    );
    const person = el('a', { href: '/contact/', class: 'ae-chat__person' }, 'Talk to a person');
    const close = el('button', { type: 'button', class: 'ae-chat__close', 'aria-label': 'Close the assistant' }, '×');
    close.addEventListener('click', () => this.dialog.close());

    // A live region that keeps its list semantics: role="log" on a wrapper, a real list inside.
    this.list = el('ol', { class: 'ae-chat__list' });
    this.log = el(
      'div',
      { class: 'ae-chat__log', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversation', tabindex: '0' },
      this.list,
    );
    this.statusLine = el('p', { class: 'ae-chat__status', role: 'status' });
    this.check = el('div', { class: 'ae-chat__check' });

    this.input = el('textarea', {
      id: 'ae-chat-input',
      name: 'message',
      rows: '3',
      required: '',
      'aria-describedby': 'ae-chat-hint ae-chat-counter',
    });
    this.counter = el('p', { id: 'ae-chat-counter', class: 'ae-chat__counter', 'aria-live': 'off' });
    this.send = el('button', { type: 'submit', class: 'ae-chat__send' }, 'Send');
    this.form = el(
      'form',
      { class: 'ae-chat__form', novalidate: '' },
      el('label', { for: 'ae-chat-input', class: 'ae-chat__label' }, 'Your question'),
      this.input,
      el(
        'p',
        { id: 'ae-chat-hint', class: 'ae-chat__hint' },
        'Don’t share personal or confidential information. Answers come only from this website and may contain mistakes.',
      ),
      el('div', { class: 'ae-chat__row' }, this.counter, this.send),
    );
    this.input.addEventListener('input', () => this.updateCounter());
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        this.form.requestSubmit();
      }
    });
    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.submit();
    });

    this.dialog = el(
      'dialog',
      { class: 'ae-chat', 'aria-labelledby': 'ae-chat-title', 'aria-describedby': 'ae-chat-disclosure' },
      el(
        'header',
        { class: 'ae-chat__header' },
        el('div', {}, title, disclosure),
        el('div', { class: 'ae-chat__actions' }, person, close),
      ),
      this.log,
      this.check,
      this.statusLine,
      this.form,
      el('p', { class: 'ae-chat__about' }, el('a', { href: '/assistant/how-it-works/' }, 'How our assistant works')),
    );
    this.dialog.addEventListener('close', () => this.opener?.focus());
    document.body.append(this.dialog);
    this.addMessage('assistant', GREETING);
  }

  open(opener: HTMLElement) {
    this.opener = opener;
    if (!this.dialog.open) this.dialog.showModal();
    this.input.focus();
    if (!this.status) void this.loadStatus();
  }

  private updateCounter() {
    const max = this.status?.maxMessageChars ?? 500;
    const left = max - this.input.value.length;
    this.counter.textContent = `${Math.max(left, 0)} characters left`;
    this.counter.classList.toggle('ae-chat__counter--over', left < 0);
  }

  private async loadStatus() {
    try {
      const res = await fetch(`${API}/v1/chat/status`, { credentials: 'omit', cache: 'no-store' });
      this.status = res.ok ? ((await res.json()) as Status) : null;
    } catch {
      this.status = null;
    }
    if (!this.status?.available) return this.unavailable();
    this.input.maxLength = this.status.maxMessageChars;
    this.updateCounter();
    if (this.status.turnstileSiteKey) this.mountTurnstile(this.status);
  }

  /** Kill switch, spend cap or no API: the contact form instead of the chat. */
  private unavailable(text = UNAVAILABLE) {
    this.form.hidden = true;
    this.check.hidden = true;
    const p = el('p', {}, text, ' ', el('a', { href: '/contact/' }, 'Open the contact form'));
    this.addNode('assistant', p);
  }

  /** Turnstile runs before the first message, inside the chat window, and only once it is open. */
  private mountTurnstile(status: Status) {
    this.check.append(el('p', { class: 'ae-chat__check-note' }, 'A quick spam check runs before your first message.'));
    const slot = el('div');
    this.check.append(slot);
    const render = () => {
      if (!window.turnstile || this.widgetId !== null) return;
      this.widgetId = window.turnstile.render(slot, {
        sitekey: status.turnstileSiteKey,
        action: status.turnstileAction,
        appearance: 'interaction-only',
        callback: (token: string) => (this.turnstileToken = token),
        'expired-callback': () => (this.turnstileToken = null),
        'error-callback': () => (this.turnstileToken = null),
      });
    };
    if (window.turnstile) return render();
    const script = el('script', { src: TURNSTILE_SRC, async: '' });
    script.addEventListener('load', render);
    document.head.append(script);
  }

  private resetTurnstile() {
    this.turnstileToken = null;
    if (window.turnstile && this.widgetId !== null) window.turnstile.reset(this.widgetId);
  }

  private async session(): Promise<boolean> {
    if (this.chatToken) return true;
    if (this.status?.turnstileSiteKey && !this.turnstileToken) {
      this.say('Please wait for the spam check to finish, then send again.');
      return false;
    }
    try {
      const res = await fetch(`${API}/v1/chat/session`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ turnstileToken: this.turnstileToken }),
      });
      const body = (await res.json().catch(() => ({}))) as { chatToken?: string; status?: string };
      this.resetTurnstile();
      if (res.ok && body.chatToken) {
        this.chatToken = body.chatToken;
        this.check.hidden = true;
        return true;
      }
      if (body.status === 'disabled' || body.status === 'cap_reached') this.unavailable();
      else if (body.status === 'rate_limited')
        this.say('Too many new chats from your connection. Please try again later.');
      else this.say('The spam check didn’t pass. Please try again.');
    } catch {
      this.say(FAILED);
    }
    return false;
  }

  private say(text: string) {
    this.statusLine.textContent = text;
  }

  private addNode(role: Message['role'], content: Node): HTMLLIElement {
    const who = role === 'user' ? 'You' : 'AI assistant';
    const item = el(
      'li',
      { class: `ae-chat__msg ae-chat__msg--${role}` },
      el('p', { class: 'ae-chat__who' }, who),
      el('div', { class: 'ae-chat__text' }, content),
    );
    this.list.append(item);
    this.log.scrollTop = this.log.scrollHeight;
    return item;
  }

  private addMessage(role: Message['role'], text: string): HTMLLIElement {
    return this.addNode(role, role === 'assistant' ? this.linkify(text) : document.createTextNode(text));
  }

  /** Turns the site paths the API lists (and only those) into links. Everything else stays text. */
  private linkify(text: string): DocumentFragment {
    const frag = document.createDocumentFragment();
    const paths = (this.status?.paths ?? []).slice().sort((a, b) => b.length - a.length);
    if (!paths.length) {
      frag.append(text);
      return frag;
    }
    const escaped = paths.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    // A path counts only on its own: not inside a longer path, a word or a URL.
    const re = new RegExp(`(?<![\\w/.:-])(${escaped.join('|')})(?![\\w/-])`, 'g');
    let last = 0;
    for (const m of text.matchAll(re)) {
      frag.append(text.slice(last, m.index));
      frag.append(el('a', { href: m[0] }, m[0]));
      last = m.index + m[0].length;
    }
    frag.append(text.slice(last));
    return frag;
  }

  private async submit() {
    if (this.busy || !this.status?.available) return;
    const text = this.input.value.trim();
    if (!text) return this.say('Type a question first.');
    if (text.length > this.status.maxMessageChars) return this.say('Your message is too long.');
    this.say('');
    this.busy = true;
    this.send.disabled = true;
    try {
      if (!(await this.session())) return;
      this.input.value = '';
      this.updateCounter();
      this.addMessage('user', text);
      this.history.push({ role: 'user', content: text });
      await this.answer();
    } finally {
      this.busy = false;
      this.send.disabled = false;
      if (!this.form.hidden) this.input.focus();
    }
  }

  private async answer() {
    const item = this.addNode('assistant', document.createTextNode(''));
    const target = item.querySelector<HTMLDivElement>('.ae-chat__text')!;
    this.log.setAttribute('aria-busy', 'true');
    let reply = '';
    let outcome: 'done' | 'blocked' | 'error' = 'error';
    let signature = '';
    let status = '';
    try {
      const res = await fetch(`${API}/v1/chat/messages`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({ chatToken: this.chatToken, messages: this.history }),
      });
      if (!res.ok || !res.body) {
        status = ((await res.json().catch(() => ({}))) as { status?: string }).status ?? '';
      } else {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let end: number;
          while ((end = buffer.indexOf('\n\n')) >= 0) {
            const block = buffer.slice(0, end);
            buffer = buffer.slice(end + 2);
            const name = /^event: (.*)$/m.exec(block)?.[1];
            const data = JSON.parse(/^data: (.*)$/m.exec(block)?.[1] ?? '{}') as Record<string, string>;
            if (name === 'delta') {
              reply += data.text ?? '';
              target.textContent = reply;
              this.log.scrollTop = this.log.scrollHeight;
            } else if (name === 'done') {
              outcome = 'done';
              signature = data.signature ?? '';
            } else if (name === 'blocked') {
              outcome = 'blocked';
            }
          }
        }
      }
    } catch {
      outcome = 'error';
    }
    this.log.setAttribute('aria-busy', 'false');

    if (outcome === 'done') {
      target.replaceChildren(this.linkify(reply));
      this.history.push({ role: 'assistant', content: reply, signature });
      if (this.history.filter((m) => m.role === 'user').length >= (this.status?.maxTurns ?? 10)) {
        this.endConversation();
      }
      return;
    }
    // The question was not answered: take it out of the history so the next one can be sent.
    this.history.pop();
    if (outcome === 'blocked') return target.replaceChildren(this.linkify(BLOCKED));
    if (status === 'verification_failed') {
      // The chat token expired (30 minutes): a new spam check starts a new conversation.
      this.chatToken = null;
      this.history = [];
      this.check.hidden = false;
      return target.replaceChildren('This chat has expired. Please send your question again to start a new one.');
    }
    if (status === 'conversation_limit') return this.endConversation(target);
    if (status === 'disabled' || status === 'cap_reached') {
      item.remove();
      return this.unavailable();
    }
    if (status === 'rate_limited')
      return target.replaceChildren('You’re sending messages too quickly. Please wait a minute.');
    target.replaceChildren(this.linkify(FAILED));
  }

  private endConversation(target?: HTMLElement) {
    const text = 'This conversation has reached its limit. For more help, talk to a person through the contact form.';
    if (target) target.replaceChildren(this.linkify(text));
    else this.addMessage('assistant', text);
    this.form.hidden = true;
  }
}

let instance: Chat | undefined;

function stylesheet(): Promise<void> {
  if (document.querySelector('link[data-chat-css]')) return Promise.resolve();
  const link = el('link', { rel: 'stylesheet', href: '/chat/chat.css', 'data-chat-css': '' });
  const loaded = new Promise<void>((resolve) => {
    link.addEventListener('load', () => resolve());
    link.addEventListener('error', () => resolve());
  });
  document.head.append(link);
  return loaded;
}

export async function open(opener: HTMLElement) {
  await stylesheet();
  instance ??= new Chat();
  instance.open(opener);
}

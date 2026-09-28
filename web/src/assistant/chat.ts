// The AI assistant, loaded by /chat/start.js when the visitor presses "Start the assistant" on
// /assistant/. It takes over the markup that page renders at build time: the "AI assistant" label and
// the first message (the disclosure) are already on screen, and the input stays disabled until the
// assistant is available and ready.
//
// The conversation lives in memory only and disappears when the tab closes: nothing is written to
// cookies or any browser storage by this code. Cloudflare Turnstile (loaded here, after the press) keeps
// one security entry in its own frame; see the cookies page. No inline styles or scripts, so the CSP holds.
import { ASSISTANT_EMAIL, strings, type AssistantStrings } from './strings';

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

function part<T extends HTMLElement>(root: HTMLElement, name: string): T {
  const node = root.querySelector<T>(`[data-chat-${name}]`);
  if (!node) throw new Error(`assistant markup is missing data-chat-${name}`);
  return node;
}

class Chat {
  private t: AssistantStrings;
  private log: HTMLElement;
  private list: HTMLOListElement;
  private form: HTMLFormElement;
  private input: HTMLTextAreaElement;
  private send: HTMLButtonElement;
  private counter: HTMLElement;
  private check: HTMLElement;
  private statusLine: HTMLElement;
  private startButton: HTMLButtonElement;
  private status: Status | null = null;
  private history: Message[] = [];
  private chatToken: string | null = null;
  private turnstileToken: string | null = null;
  private widgetId: string | null = null;
  private busy = false;

  constructor(root: HTMLElement) {
    this.t = strings(document.documentElement.lang);
    this.log = part(root, 'log');
    this.list = part(root, 'list');
    this.form = part(root, 'form');
    this.input = part(root, 'input');
    this.send = part(root, 'send');
    this.counter = part(root, 'counter');
    this.check = part(root, 'check');
    this.statusLine = part(root, 'status');
    this.startButton = part(root, 'start');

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
  }

  async start() {
    this.say(this.t.starting);
    try {
      const res = await fetch(`${API}/v1/chat/status`, { credentials: 'omit', cache: 'no-store' });
      this.status = res.ok ? ((await res.json()) as Status) : null;
    } catch {
      this.status = null;
    }
    this.say('');
    this.startButton.hidden = true;
    if (!this.status?.available) return this.unavailable();
    this.input.maxLength = this.status.maxMessageChars;
    this.input.disabled = false;
    this.send.disabled = false;
    this.updateCounter();
    if (this.status.turnstileSiteKey) this.mountTurnstile(this.status);
    this.input.focus();
  }

  private updateCounter() {
    const max = this.status?.maxMessageChars ?? 500;
    const left = max - this.input.value.length;
    this.counter.textContent = this.t.charactersLeft(Math.max(left, 0));
    this.counter.classList.toggle('ae-chat__counter--over', left < 0);
  }

  /** Switched off, today's spend cap reached, or no API: say so and give the email address. */
  private unavailable() {
    this.form.hidden = true;
    this.check.hidden = true;
    this.addMessage('assistant', this.t.unavailable);
  }

  /** Turnstile runs before the first message, and only after the visitor started the assistant. */
  private mountTurnstile(status: Status) {
    this.check.append(el('p', { class: 'ae-chat__check-note' }, this.t.checkNote));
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
      this.say(this.t.checkWait);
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
      else if (body.status === 'rate_limited') this.say(this.t.tooManyChats);
      else this.say(this.t.checkFailed);
    } catch {
      this.say(this.t.failed);
    }
    return false;
  }

  private say(text: string) {
    this.statusLine.textContent = text;
  }

  private addNode(role: Message['role'], content: Node): HTMLLIElement {
    const who = role === 'user' ? this.t.you : this.t.label;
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

  /** Turns the site paths the API lists (and only those), and the contact email, into links. */
  private linkify(text: string): DocumentFragment {
    const frag = document.createDocumentFragment();
    const email = ASSISTANT_EMAIL;
    const paths = (this.status?.paths ?? []).slice().sort((a, b) => b.length - a.length);
    const escaped = [...paths, email].map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    // A path counts only on its own: not inside a longer path, a word or a URL.
    const re = new RegExp(`(?<![\\w/.:@-])(${escaped.join('|')})(?![\\w/@-])`, 'g');
    let last = 0;
    for (const m of text.matchAll(re)) {
      frag.append(text.slice(last, m.index));
      const href = m[0] === email ? `mailto:${email}` : m[0];
      frag.append(el('a', { href }, m[0]));
      last = m.index + m[0].length;
    }
    frag.append(text.slice(last));
    return frag;
  }

  private async submit() {
    if (this.busy || !this.status?.available) return;
    const text = this.input.value.trim();
    if (!text) return this.say(this.t.typeFirst);
    if (text.length > this.status.maxMessageChars) return this.say(this.t.tooLong);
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
    let outcome: 'done' | 'blocked' | 'refused' | 'error' = 'error';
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
            } else if (name === 'blocked' || name === 'refused') {
              outcome = name;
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
    if (outcome === 'blocked') return target.replaceChildren(this.linkify(this.t.blocked));
    if (outcome === 'refused') return target.replaceChildren(this.linkify(this.t.refused));
    if (status === 'verification_failed') {
      // The chat token expired (30 minutes): a new security check starts a new conversation.
      this.chatToken = null;
      this.history = [];
      this.check.hidden = false;
      this.resetTurnstile();
      return target.replaceChildren(this.t.expired);
    }
    if (status === 'conversation_limit') return this.endConversation(target);
    if (status === 'disabled' || status === 'cap_reached') {
      item.remove();
      return this.unavailable();
    }
    if (status === 'rate_limited') return target.replaceChildren(this.t.tooFast);
    target.replaceChildren(this.linkify(this.t.failed));
  }

  private endConversation(target?: HTMLElement) {
    if (target) target.replaceChildren(this.linkify(this.t.limit));
    else this.addMessage('assistant', this.t.limit);
    this.form.hidden = true;
  }
}

let instance: Chat | undefined;

export async function start(root: HTMLElement) {
  if (instance) return;
  instance = new Chat(root);
  await instance.start();
}

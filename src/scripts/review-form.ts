// Client behaviour for the review-request form. The server re-validates everything; this script only
// gives fast, accessible feedback and shows the honest outcome the server reports. Nothing is stored
// in the browser.
import { site } from '@/config/site';
import { contact } from '@/i18n/en/contact';
import { type ErrorCode, type FieldName, isReviewOnlyRequired, validateReviewRequest } from '@/lib/form/schema';

declare global {
  interface Window {
    turnstile?: {
      render(el: HTMLElement, opts: Record<string, unknown>): string;
      reset(id?: string): void;
    };
  }
}

interface FormConfig {
  configured: boolean;
  siteKey: string | null;
  action: string;
  ticket: string;
}

const ENDPOINT = '/api/review-request/';
const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const FIELD_ORDER: FieldName[] = [
  'topic',
  'name',
  'email',
  'company',
  'website',
  'system',
  'touchpoint',
  'markets',
  'message',
  'consent',
];

type StateKey = keyof typeof contact.states;

export function initReviewForm(): void {
  const form = document.querySelector<HTMLFormElement>('#review-form');
  const summary = document.querySelector<HTMLElement>('#error-summary');
  const status = document.querySelector<HTMLElement>('#form-status');
  const slot = document.querySelector<HTMLElement>('#turnstile-slot');
  const submit = form?.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!form || !summary || !status || !slot || !submit) return;

  let config: Promise<FormConfig | null> | null = null;
  let turnstileToken: string | null = null;
  let widgetId: string | null = null;
  let sending = false;

  // Preselect the topic from ?topic=review|workshop, used by the CTAs across the site.
  const requested = new URLSearchParams(location.search).get('topic');
  const radio = form.querySelector<HTMLInputElement>(`input[name="topic"][value="${CSS.escape(requested ?? '')}"]`);
  if (radio) radio.checked = true;

  const topic = () => form.querySelector<HTMLInputElement>('input[name="topic"]:checked')?.value ?? '';

  function syncRequiredLabels(): void {
    const current = topic();
    form!.querySelectorAll<HTMLElement>('[data-field][data-required="review"]').forEach((field) => {
      const name = field.dataset.field as FieldName;
      const required = isReviewOnlyRequired(name, current);
      const label = field.querySelector<HTMLElement>('[data-req-label]');
      if (label) label.textContent = required ? `(${contact.form.required})` : `(${contact.form.optional})`;
      field.querySelector('input, textarea')?.toggleAttribute('required', required);
    });
    const messageLabel = form!.querySelector<HTMLLabelElement>('label[for="f-message"]');
    if (messageLabel?.firstChild) {
      messageLabel.firstChild.textContent = `${
        current === 'workshop' ? contact.form.fields.message.workshopLabel : contact.form.fields.message.label
      } `;
    }
  }
  syncRequiredLabels();
  form.addEventListener('change', (e) => {
    if ((e.target as HTMLInputElement).name === 'topic') syncRequiredLabels();
  });

  function loadConfig(): Promise<FormConfig | null> {
    config ??= fetch(ENDPOINT, { headers: { Accept: 'application/json' }, cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<FormConfig>) : null))
      .then((c) => {
        if (c?.configured && c.siteKey) mountTurnstile(c);
        return c;
      })
      .catch(() => null);
    return config;
  }

  function mountTurnstile(c: FormConfig): void {
    const render = () => {
      if (!window.turnstile || widgetId !== null) return;
      widgetId = window.turnstile.render(slot!, {
        sitekey: c.siteKey,
        action: c.action,
        appearance: 'interaction-only',
        callback: (token: string) => (turnstileToken = token),
        'expired-callback': () => (turnstileToken = null),
        'error-callback': () => (turnstileToken = null),
        'timeout-callback': () => (turnstileToken = null),
      });
    };
    if (window.turnstile) return render();
    const script = document.createElement('script');
    script.src = TURNSTILE_SRC;
    script.async = true;
    script.addEventListener('load', render);
    document.head.append(script);
  }

  // Fetch the signed ticket (and load Turnstile) only once the visitor starts using the form.
  form.addEventListener('focusin', () => void loadConfig(), { once: true });

  function fieldContainer(name: FieldName): HTMLElement | null {
    return form!.querySelector<HTMLElement>(`[data-field="${name}"]`);
  }

  function clearErrors(): void {
    summary!.hidden = true;
    summary!.querySelector('ul')!.replaceChildren();
    form!.querySelectorAll<HTMLElement>('[data-error]').forEach((el) => (el.textContent = ''));
    form!.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  }

  function showErrors(errors: Partial<Record<FieldName, ErrorCode>>): void {
    const list = summary!.querySelector('ul')!;
    for (const name of FIELD_ORDER) {
      const code = errors[name];
      const container = fieldContainer(name);
      if (!code || !container) continue;
      const message = contact.errors[code];
      const errorEl = container.querySelector<HTMLElement>('[data-error]');
      if (errorEl) errorEl.textContent = message;
      const control = container.querySelector<HTMLInputElement>('input, textarea');
      control?.setAttribute('aria-invalid', 'true');
      const labelText =
        name === 'topic'
          ? contact.form.topic.label
          : name === 'consent'
            ? 'Consent'
            : (contact.form.fields[name as keyof typeof contact.form.fields] as { label: string }).label;
      const link = document.createElement('a');
      link.href = `#${control?.id ?? ''}`;
      link.textContent = `${labelText} — ${message}`;
      link.addEventListener('click', (e) => {
        e.preventDefault();
        control?.focus();
      });
      const li = document.createElement('li');
      li.append(link);
      list.append(li);
    }
    summary!.hidden = false;
    summary!.focus();
  }

  function showState(key: Exclude<StateKey, 'errorSummary'>, withEmail = true): void {
    const state = contact.states[key];
    status!.dataset.state = key;
    status!.setAttribute('role', key === 'notConfigured' ? 'status' : 'alert');
    status!.querySelector('.form-status__title')!.textContent = state.title;
    const text = status!.querySelector('.form-status__text')!;
    text.replaceChildren(state.text);
    if (withEmail && 'text' in state && state.text.endsWith(' at')) {
      const a = document.createElement('a');
      a.href = `mailto:${site.contactEmail}`;
      a.textContent = site.contactEmail;
      text.append(' ', a, '.');
    }
    status!.hidden = false;
    status!.focus();
  }

  function setSending(on: boolean): void {
    sending = on;
    submit!.setAttribute('aria-busy', String(on));
    submit!.disabled = on;
    submit!.textContent = on ? contact.form.sending : contact.form.submit;
  }

  function resetVerification(): void {
    turnstileToken = null;
    if (window.turnstile && widgetId !== null) window.turnstile.reset(widgetId);
    config = null; // fetch a fresh ticket next time
    void loadConfig();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sending) return;
    clearErrors();
    status.hidden = true;

    const fd = new FormData(form);
    const payload: Record<string, unknown> = Object.fromEntries(
      [...fd.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : '']),
    );
    payload.consent = fd.get('consent') === 'on';

    const local = validateReviewRequest(payload);
    if (!local.ok) return showErrors(local.errors);

    setSending(true);
    try {
      const c = await loadConfig();
      if (!c) return showState('failed');
      if (c.configured && !turnstileToken) return showState('verification');

      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ...payload, ticket: c.ticket, turnstileToken }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        status?: string;
        errors?: Partial<Record<FieldName, ErrorCode>>;
      };

      switch (body.status) {
        case 'sent':
          form.reset();
          location.assign('/contact/thanks/');
          return;
        case 'invalid':
          return showErrors(body.errors ?? {});
        case 'not_configured':
          return showState('notConfigured');
        case 'rate_limited':
          return showState('rateLimited');
        case 'too_fast':
          return showState('tooFast', false);
        case 'verification_failed':
          resetVerification();
          return showState('verification');
        default:
          resetVerification();
          return showState('failed');
      }
    } catch {
      return showState('failed');
    } finally {
      setSending(false);
    }
  });
}

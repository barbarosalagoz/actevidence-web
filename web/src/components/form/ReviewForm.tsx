import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { site } from '@/config/site';
import { contact } from '@/i18n/en/contact';
import { API_BASE, type FormSession, fetchFormSession, submitReviewRequest } from '@/lib/form/api';
import {
  type ErrorCode,
  type FieldName,
  TEXT_RULES,
  type Topic,
  TOPICS,
  isReviewOnlyRequired,
  validateReviewRequest,
} from '@/lib/form/schema';
import { FormField } from './FormField';
import s from './ReviewForm.module.css';

type Errors = Partial<Record<FieldName, ErrorCode>>;
type StateKey = Exclude<keyof typeof contact.states, 'errorSummary'>;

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
/** Honeypot field name. Off-screen, never filled by people. */
export const HONEYPOT_FIELD = 'fax';

const f = contact.form.fields;

function labelFor(name: FieldName): string {
  if (name === 'topic') return contact.form.topic.label;
  if (name === 'consent') return 'Consent';
  return f[name].label;
}

/** Topic preselected by ?topic= (used by CTAs across the site). The server render always uses 'review'. */
function topicFromUrl(): Topic {
  const t = new URLSearchParams(window.location.search).get('topic');
  return (TOPICS as readonly string[]).includes(t ?? '') ? (t as Topic) : 'review';
}
const noSubscribe = () => () => {};

declare global {
  interface Window {
    turnstile?: { render(el: HTMLElement, opts: Record<string, unknown>): string; reset(id?: string): void };
  }
}
const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/**
 * The review-request form. Validation runs here for fast feedback and again on the server.
 * Until the API is connected (PUBLIC_ENV__API_BASE unset), a valid submission shows the
 * "not connected" state: nothing is sent and nothing is stored, and the page says so.
 */
export function ReviewForm() {
  const urlTopic = useSyncExternalStore(noSubscribe, topicFromUrl, () => 'review' as Topic);
  const [picked, setTopic] = useState<Topic | null>(null);
  const topic = picked ?? urlTopic;
  const [errors, setErrors] = useState<Errors>({});
  const [state, setState] = useState<StateKey | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<Promise<FormSession | null> | null>(null);
  const turnstileToken = useRef<string | null>(null);
  const widgetId = useRef<string | null>(null);
  const [sending, setSending] = useState(false);

  /** Loads Turnstile only when the API asks for it, and only after the visitor starts the form. */
  function mountTurnstile(session: FormSession) {
    const render = () => {
      if (!window.turnstile || widgetId.current !== null || !slotRef.current) return;
      widgetId.current = window.turnstile.render(slotRef.current, {
        sitekey: session.turnstileSiteKey,
        action: session.turnstileAction,
        appearance: 'interaction-only',
        callback: (token: string) => (turnstileToken.current = token),
        'expired-callback': () => (turnstileToken.current = null),
        'error-callback': () => (turnstileToken.current = null),
      });
    };
    if (window.turnstile) return render();
    const script = document.createElement('script');
    script.src = TURNSTILE_SRC;
    script.async = true;
    script.addEventListener('load', render);
    document.head.append(script);
  }

  function ensureSession(): Promise<FormSession | null> {
    if (!API_BASE) return Promise.resolve(null);
    sessionRef.current ??= fetchFormSession().then((session) => {
      if (session?.turnstileSiteKey) mountTurnstile(session);
      return session;
    });
    return sessionRef.current;
  }

  /** After a failure that may have used up the session, start a fresh one for the retry. */
  function resetSession() {
    sessionRef.current = null;
    turnstileToken.current = null;
    if (window.turnstile && widgetId.current !== null) window.turnstile.reset(widgetId.current);
    void ensureSession();
  }

  useEffect(() => {
    if (Object.keys(errors).length) summaryRef.current?.focus();
  }, [errors]);
  useEffect(() => {
    if (state) statusRef.current?.focus();
  }, [state]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    setState(null);
    const fd = new FormData(event.currentTarget);
    const payload: Record<string, unknown> = Object.fromEntries(
      [...fd.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : '']),
    );
    payload.consent = fd.get('consent') === 'on';
    const result = validateReviewRequest(payload);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    if (!API_BASE) {
      setState('notConfigured');
      return;
    }
    setSending(true);
    try {
      const session = await ensureSession();
      if (!session) return setState('failed');
      if (session.turnstileSiteKey && !turnstileToken.current) return setState('verification');
      const outcome = await submitReviewRequest(session, payload, turnstileToken.current);
      switch (outcome.kind) {
        case 'received':
          window.location.assign('/contact/thanks/');
          return;
        case 'invalid':
          return setErrors(outcome.errors);
        case 'rate_limited':
          return setState('rateLimited');
        case 'too_fast':
          return setState('tooFast');
        case 'verification_failed':
          resetSession();
          return setState('verification');
        default:
          resetSession();
          return setState('failed');
      }
    } finally {
      setSending(false);
    }
  }

  const required = (name: FieldName) =>
    isReviewOnlyRequired(name, topic) || !['website', 'system', 'touchpoint', 'markets'].includes(name);
  const reqText = (name: FieldName) => (required(name) ? contact.form.required : contact.form.optional);
  const err = (name: FieldName) => (errors[name] ? contact.errors[errors[name]] : undefined);
  const errorList = FIELD_ORDER.filter((n) => errors[n]);
  const st = state ? contact.states[state] : null;

  return (
    <div className={s.formCard}>
      <div
        ref={summaryRef}
        className={s.errorSummary}
        role="alert"
        tabIndex={-1}
        hidden={errorList.length === 0}
        id="error-summary"
      >
        <p className={s.errorSummaryTitle}>{contact.states.errorSummary}</p>
        <ul>
          {errorList.map((name) => (
            <li key={name}>
              <a
                href={`#f-${name}`}
                onClick={(e) => {
                  e.preventDefault();
                  formRef.current?.querySelector<HTMLElement>(`[name="${name}"]`)?.focus();
                }}
              >
                {labelFor(name)} — {contact.errors[errors[name]!]}
              </a>
            </li>
          ))}
        </ul>
      </div>

      <div
        ref={statusRef}
        id="form-status"
        className={s.formStatus}
        tabIndex={-1}
        role={state === 'notConfigured' ? 'status' : 'alert'}
        hidden={!st}
        data-state={state ?? undefined}
      >
        {st && (
          <>
            <p className={s.formStatusTitle}>{st.title}</p>
            <p className={s.formStatusText}>
              {st.text}
              {st.text.endsWith(' at') && (
                <>
                  {' '}
                  <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.
                </>
              )}
            </p>
          </>
        )}
      </div>

      <form
        ref={formRef}
        id="review-form"
        className={s.form}
        onSubmit={(e) => void onSubmit(e)}
        onFocus={() => void ensureSession()}
        noValidate
      >
        <fieldset className={s.topic}>
          <legend>
            {contact.form.topic.label} <span className={s.req}>({contact.form.required})</span>
          </legend>
          <div className={s.topicOptions}>
            {contact.form.topic.options.map((o) => (
              <label key={o.value} className={s.topicOption}>
                <input
                  type="radio"
                  name="topic"
                  value={o.value}
                  checked={topic === o.value}
                  onChange={() => setTopic(o.value as Topic)}
                  aria-describedby="f-topic-error"
                />
                <span>{o.label}</span>
              </label>
            ))}
          </div>
          <p id="f-topic-error" className="field__error">
            {err('topic')}
          </p>
        </fieldset>

        <div className={s.fieldGrid}>
          <FormField
            name="name"
            label={f.name.label}
            autoComplete={f.name.autocomplete}
            maxLength={TEXT_RULES.name.max}
            required={required('name')}
            requiredText={reqText('name')}
            error={err('name')}
          />
          <FormField
            name="email"
            label={f.email.label}
            hint={f.email.hint}
            type="email"
            autoComplete={f.email.autocomplete}
            maxLength={TEXT_RULES.email.max}
            required={required('email')}
            requiredText={reqText('email')}
            error={err('email')}
          />
          <FormField
            name="company"
            label={f.company.label}
            autoComplete={f.company.autocomplete}
            maxLength={TEXT_RULES.company.max}
            required={required('company')}
            requiredText={reqText('company')}
            error={err('company')}
          />
          <FormField
            name="website"
            label={f.website.label}
            hint={f.website.hint}
            inputMode="url"
            autoComplete={f.website.autocomplete}
            maxLength={TEXT_RULES.website.max}
            required={required('website')}
            requiredText={reqText('website')}
            error={err('website')}
          />
        </div>
        <FormField
          name="system"
          label={f.system.label}
          hint={f.system.hint}
          maxLength={TEXT_RULES.system.max}
          required={required('system')}
          requiredText={reqText('system')}
          error={err('system')}
        />
        <FormField
          name="touchpoint"
          label={f.touchpoint.label}
          hint={f.touchpoint.hint}
          multiline
          maxLength={TEXT_RULES.touchpoint.max}
          required={required('touchpoint')}
          requiredText={reqText('touchpoint')}
          error={err('touchpoint')}
        />
        <FormField
          name="markets"
          label={f.markets.label}
          hint={f.markets.hint}
          maxLength={TEXT_RULES.markets.max}
          required={required('markets')}
          requiredText={reqText('markets')}
          error={err('markets')}
        />
        <FormField
          name="message"
          label={topic === 'workshop' ? f.message.workshopLabel : f.message.label}
          hint={f.message.hint}
          multiline
          maxLength={TEXT_RULES.message.max}
          required
          requiredText={reqText('message')}
          error={err('message')}
        />

        <p className={s.sensitive}>{contact.form.sensitive}</p>

        <div className={s.hp} aria-hidden="true">
          <label htmlFor="f-hp">Fax number (leave this empty)</label>
          <input id="f-hp" type="text" name={HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" />
        </div>

        <div className={s.consent}>
          <label className={s.consentLabel}>
            <input
              type="checkbox"
              name="consent"
              id="f-consent"
              required
              aria-describedby="f-consent-error"
              aria-invalid={errors.consent ? true : undefined}
            />
            <span>
              {f.consent.label} <a href="/privacy/">privacy notice</a>.
            </span>
          </label>
          <p id="f-consent-error" className="field__error">
            {err('consent')}
          </p>
        </div>

        <div ref={slotRef} className={s.turnstileSlot} />

        <button type="submit" className={`btn btn--primary ${s.submit}`} aria-busy={sending} disabled={sending}>
          {sending ? contact.form.sending : contact.form.submit}
        </button>
      </form>
    </div>
  );
}

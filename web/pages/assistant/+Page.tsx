import '@/assistant/chat.css';
import { PageHero } from '@/components/layout/PageHero';
import { Section } from '@/components/ui/Section';
import { ASSISTANT_EMAIL, strings } from '@/assistant/strings';
import { site } from '@/config/site';

// Rendered at build time: the "AI assistant" label and the first message (the disclosure) are in the
// HTML itself, so they are visible before any script runs and before anything can be typed. The input
// stays disabled until the visitor starts the assistant (/chat/start.js, then /chat/chat.js).
const t = strings(site.locale);

export default function Page() {
  return (
    <>
      <PageHero
        eyebrow="AI assistant"
        title="Ask our AI assistant"
        lede="Our assistant is an AI, not a person. It answers questions about ActEvidence’s services, process and pricing, and the basics of Article 50. It cannot give legal advice or tell you whether you comply with the law."
      />
      <Section labelledby="ae-chat-title" tight>
        <div className="ae-chat" data-chat-root="">
          <div className="ae-chat__header">
            <span className="ae-chat__label-ai">{t.label}</span>
            <h2 id="ae-chat-title" className="ae-chat__title">
              {t.title}
            </h2>
          </div>
          <div
            className="ae-chat__log"
            role="log"
            aria-live="polite"
            aria-label="Conversation"
            tabIndex={0}
            data-chat-log=""
          >
            <ol className="ae-chat__list" data-chat-list="">
              <li className="ae-chat__msg ae-chat__msg--assistant" data-chat-disclosure="">
                <p className="ae-chat__who">{t.label}</p>
                <div className="ae-chat__text">{t.greeting}</div>
              </li>
            </ol>
          </div>
          <div className="ae-chat__check" data-chat-check="" />
          <p className="ae-chat__status" role="status" data-chat-status="" />
          <form className="ae-chat__form" noValidate data-chat-form="">
            <label htmlFor="ae-chat-input" className="ae-chat__input-label">
              {t.inputLabel}
            </label>
            <textarea
              id="ae-chat-input"
              name="message"
              rows={3}
              required
              disabled
              aria-describedby="ae-chat-hint ae-chat-counter"
              data-chat-input=""
            />
            <p id="ae-chat-hint" className="ae-chat__hint">
              {t.hint}
            </p>
            <div className="ae-chat__row">
              <p id="ae-chat-counter" className="ae-chat__counter" aria-live="off" data-chat-counter="" />
              <button type="submit" className="ae-chat__send" disabled data-chat-send="">
                {t.send}
              </button>
            </div>
          </form>
          {/* Shown by /chat/start.js. Starting loads the assistant and, only then, the security check. */}
          <button type="button" className="ae-chat__start" hidden data-chat-start="">
            {t.start}
          </button>
          <noscript>
            <p className="ae-chat__noscript">
              The assistant needs JavaScript. You can also email{' '}
              <a href={`mailto:${ASSISTANT_EMAIL}`}>{ASSISTANT_EMAIL}</a>.
            </p>
          </noscript>
          <p className="ae-chat__about">
            <a href="/assistant/how-it-works/">{t.howItWorks}</a>
          </p>
        </div>
      </Section>
    </>
  );
}

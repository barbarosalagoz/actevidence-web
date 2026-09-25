import { PageHero } from '@/components/layout/PageHero';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Section } from '@/components/ui/Section';
import s from './page.module.css';

export default function Page() {
  return (
    <>
      <PageHero
        eyebrow="AI assistant"
        title="Ask our AI assistant"
        lede="Our assistant is an AI, not a person. It answers questions about ActEvidence using only what is published on this website, and it cannot give legal advice or tell you whether you comply with the law."
      >
        <div className="btn-row">
          {/* Shown by /chat/loader.js; without JavaScript the notice below explains what to do instead. */}
          <button type="button" className="btn btn--primary" data-chat-launcher="" hidden>
            Start a chat with the AI assistant
          </button>
          <ButtonLink href="/contact/" variant="secondary">
            Talk to a person
          </ButtonLink>
        </div>
        <noscript>
          <p className={s.notice}>
            The assistant needs JavaScript. You can reach a person through the <a href="/contact/">contact form</a>.
          </p>
        </noscript>
      </PageHero>
      <Section labelledby="before-title" tight>
        <h2 id="before-title">Before you start</h2>
        <ul className="check-list">
          <li>Please don’t share personal or confidential information in the chat.</li>
          <li>We don’t store conversations. The chat disappears when you close this tab.</li>
          <li>Answers come only from this website and can contain mistakes. Check the page it points to.</li>
        </ul>
        <p>
          <a href="/assistant/how-it-works/">How our assistant works</a>: what it tells you, what it answers from, how
          your data is handled and its limits.
        </p>
      </Section>
    </>
  );
}

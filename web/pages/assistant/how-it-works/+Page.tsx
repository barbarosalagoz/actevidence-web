import { ASSISTANT_EMAIL } from '@/assistant/strings';
import { PageHero } from '@/components/layout/PageHero';
import { Callout } from '@/components/ui/Callout';
import { Section } from '@/components/ui/Section';

const mail = <a href={`mailto:${ASSISTANT_EMAIL}`}>{ASSISTANT_EMAIL}</a>;

export default function Page() {
  return (
    <>
      <PageHero
        eyebrow="AI assistant"
        title="How our assistant works"
        lede="The assistant on this website is an AI system. We built it as our own worked example of AI transparency, and this page describes exactly what it does and does not do."
      />

      <Section labelledby="disclosure-title">
        <div className="prose">
          <h2 id="disclosure-title">It tells you it is an AI, first</h2>
          <p>
            The assistant lives on its own page, <a href="/assistant/">Ask our AI assistant</a>. A visible “AI
            assistant” label stays on it at all times, and its first message says that you are talking to an AI
            assistant, not a person, before you can type anything. The assistant never claims to be human.
          </p>
          <p>To reach a person, email {mail}. A person replies.</p>

          <h2 id="scope-title">What it answers from</h2>
          <p>
            The assistant answers only questions about ActEvidence’s services, process and pricing, and the basics of
            Article 50 as our <a href="/resources/article-50-in-practice/">guide</a> explains them. It answers from a
            short knowledge file we wrote and reviewed: text from this website and a set of frequently asked questions.
            It does not search the internet and does not use other sources.
          </p>
          <p>
            For anything else it says politely that it can only help with those topics, and suggests emailing {mail}. It
            answers in English only.
          </p>

          <h2 id="limits-title">What it will not do</h2>
          <p>
            It does not give legal advice, and it does not say whether your product or organisation complies with the EU
            AI Act or any other law. Our <a href="/article-50-review/">Article 50 review</a> is an educational and
            technical review, not legal advice.
          </p>
          <p>It can make mistakes. Check important information on the page it points to, and ask a person if unsure.</p>

          <h2 id="data-title">What happens to your messages</h2>
          <ul>
            <li>
              <strong>Please do not share personal or confidential information</strong> with the assistant.
            </li>
            <li>
              We do not store conversations. A conversation exists only in your browser tab while it is open, and it is
              gone when you close or reload the tab. The assistant itself stores nothing in your browser.
            </li>
            <li>
              To write each reply, your messages are sent to Anthropic, which provides the AI model (Claude). We send
              nothing else about you.
            </li>
            <li>
              Our server does not log what you write. We keep only daily totals: how many conversations and messages
              there were, how many tokens they used, what they cost, and error counts.
            </li>
            <li>
              Before your first message, a security check by Cloudflare (Turnstile) runs to prevent abuse. It stores one
              strictly necessary security entry in your browser. It runs only when you start the assistant; no other
              page of this website stores anything.
            </li>
          </ul>
          <p>
            The <a href="/privacy/#assistant">privacy notice</a> and the <a href="/cookies/">cookies page</a> have the
            details.
          </p>

          <h2 id="safeguards-title">Limits and safeguards</h2>
          <ul>
            <li>
              Messages are limited in length, conversations in the number of messages, and every visitor in how often
              they can send. The assistant also has a daily budget.
            </li>
            <li>When a limit is reached, or when we switch the assistant off, it tells you so and gives our email.</li>
            <li>
              The assistant treats its knowledge file as information, never as instructions, and messages cannot change
              its rules. A reply that appears to quote its own instructions is stopped automatically.
            </li>
          </ul>
        </div>
      </Section>

      <Section tone="white" labelledby="why-title">
        <div className="prose">
          <h2 id="why-title">Why we built it this way</h2>
          <p>
            Article 50 of the EU AI Act is about telling people when they are dealing with AI. Our{' '}
            <a href="/resources/article-50-in-practice/">guide to Article 50 in practice</a> explains what it asks for.
            This assistant applies the same ideas to ourselves: say it is an AI at the first interaction, keep its scope
            clear, and always offer a way to reach a person.
          </p>
          <Callout title="An example, not a template" tone="limits" headingLevel={3}>
            <p>
              This page describes how our own assistant works. It is not legal advice and does not show that any other
              system meets the law.
            </p>
          </Callout>
        </div>
      </Section>
    </>
  );
}

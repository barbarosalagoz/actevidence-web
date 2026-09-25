import { PageHero } from '@/components/layout/PageHero';
import { Callout } from '@/components/ui/Callout';
import { Section } from '@/components/ui/Section';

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
            The button that opens the assistant says “Ask our AI assistant”. When the chat window opens, its title and
            the first message say that you are talking to an AI assistant, not a person, before you type anything. The
            assistant never claims to be human.
          </p>
          <p>
            A “Talk to a person” link is always visible in the chat window. It opens our contact form, and a person
            replies.
          </p>

          <h2 id="scope-title">What it answers from</h2>
          <p>
            The assistant answers only from the content published on this website: our pages, the articles in{' '}
            <a href="/resources/">Resources</a> and the fictional <a href="/sample-report/">sample report</a>. A copy of
            that content is prepared when the website is built. The assistant does not search the internet and does not
            use other sources.
          </p>
          <p>
            If the answer is not on this website, it says so and suggests the contact form. It answers in English only;
            if you write in another language, it replies in English and offers the contact form.
          </p>

          <h2 id="limits-title">What it will not do</h2>
          <p>
            It does not give legal advice, and it does not say whether your product or organisation complies with the EU
            AI Act or any other law. Our <a href="/article-50-review/">Article 50 review</a> is an educational and
            technical review, not legal advice; when a question needs that kind of answer, the assistant points you to
            the review or to a person.
          </p>
          <p>
            It can make mistakes. Check important information on the page it points to, and ask a person if anything is
            unclear.
          </p>

          <h2 id="data-title">Your data</h2>
          <ul>
            <li>
              <strong>Please do not share personal or confidential information</strong> with the assistant.
            </li>
            <li>
              We do not store conversations. A conversation exists only in your browser tab while it is open, and it is
              gone when you close the tab. The assistant stores nothing in your browser.
            </li>
            <li>
              To write each reply, your messages are sent to Anthropic, which provides the AI model (a Claude model). We
              send nothing else about you.
            </li>
            <li>
              We keep only daily totals: how many conversations and messages there were, how many tokens they used, and
              error counts. They contain no messages and no personal data.
            </li>
          </ul>
          <p>
            The <a href="/privacy/#purpose-assistant">privacy notice</a> has the details.
          </p>

          <h2 id="safeguards-title">Limits and safeguards</h2>
          <ul>
            <li>A spam check (Cloudflare Turnstile) runs before your first message.</li>
            <li>
              Messages are limited in length, conversations in the number of messages, and every visitor in how often
              they can send. The assistant also has a daily budget.
            </li>
            <li>When a limit is reached, or when we switch the assistant off, you see the contact form instead.</li>
            <li>
              The assistant treats the website content as information, never as instructions, and messages cannot change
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

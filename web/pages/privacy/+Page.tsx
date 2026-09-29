import { ASSISTANT_EMAIL } from '@/assistant/strings';
import { LegalLayout } from '@/components/layout/LegalLayout';
import { Placeholder } from '@/components/ui/Placeholder';
import { assistantEnabled } from '@/config/features';
import { site } from '@/config/site';

const mail = <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>;

// Describes the site as deployed: static pages, no form, no API. Update before PUBLIC_ENV__CONTACT_FORM=1.
// With PUBLIC_ENV__ASSISTANT=1 it adds the AI assistant section: a draft for legal review, whose
// placeholders block production builds until counsel has reviewed it (docs/DEPLOY.md).
export default function Page() {
  const a = site.legalEntity.address;
  return (
    <LegalLayout title="Privacy notice" updated="2026-09-26">
      <h2>Who is responsible</h2>
      <p>
        {site.legalEntity.relationship} The controller is {site.legalEntity.name}, {a.street}, {a.locality}, {a.region},{' '}
        {a.country}. Contact: {mail}.
      </p>

      <h2>Visiting this website</h2>
      {assistantEnabled ? (
        <p>
          This website sets no cookies and stores nothing in your browser. It uses no analytics, no advertising and no
          tracking. Apart from the AI assistant (below), it loads nothing from third parties and has no forms.
        </p>
      ) : (
        <p>
          This website sets no cookies and stores nothing in your browser. It uses no analytics, no advertising and no
          tracking, and it loads nothing from third parties. It has no forms.
        </p>
      )}
      <p>
        The pages are delivered by Cloudflare, which necessarily processes technical data such as your IP address to
        deliver them and protect the site. We do not keep access logs of our own.
      </p>

      <h2>If you email us</h2>
      <p>
        If you write to {mail}, we receive your email address, your name if you include it, and whatever you write. We
        use it only to reply to you. Our email is hosted by mailbox.org (Heinlein Hosting GmbH) in Germany, which
        processes it on our behalf. We keep your email only as long as we need it to reply and to follow up on your
        request, then delete it.
      </p>
      <p>We do not sell your data or use it for marketing.</p>

      {assistantEnabled && <AssistantSection />}

      <h2>Your rights</h2>
      <p>
        Depending on the law that applies to you, you may have rights to access, correct or delete your personal data,
        to restrict or object to its use, and to complain to a data protection authority. To exercise them, write to{' '}
        {mail}.
      </p>

      <h2>Changes</h2>
      <p>
        We will update this notice before our processing changes, for example before we add a contact form, and show the
        date of the latest version on this page.
      </p>
    </LegalLayout>
  );
}

function AssistantSection() {
  const assistantMail = <a href={`mailto:${ASSISTANT_EMAIL}`}>{ASSISTANT_EMAIL}</a>;
  return (
    <>
      <h2 id="assistant">The AI assistant</h2>
      <Placeholder label="Legal review of this section by Av. Elif Özel Yücetürk" block>
        Draft for legal review. Remove this marker only after counsel has approved the section below.
      </Placeholder>
      <p>
        The <a href="/assistant/">AI assistant</a> answers questions about our services and the basics of Article 50. It
        runs only when you start it on its page. Please do not share personal or confidential information with it.
      </p>
      <p>
        <strong>What is processed.</strong> The messages you type, and the assistant’s earlier replies in the same
        conversation, are sent to our server and from there to Anthropic, PBC, which provides the AI model (Claude) and
        processes them on our behalf to write each reply. We send nothing else about you. Our server does not store or
        log what you write: it keeps daily totals only (numbers of conversations and messages, tokens used, cost and
        error counts). The conversation itself exists only in your browser tab and is gone when you close it.
      </p>
      <p>
        <strong>Security check.</strong> Before your first message, Cloudflare Turnstile checks that the request comes
        from a person, to prevent abuse. Cloudflare processes technical data such as your IP address for this, and
        stores one strictly necessary security entry in your browser, only if you use the assistant. See the{' '}
        <a href="/cookies/">cookies page</a>.
      </p>
      <p>
        <strong>Processors and transfers.</strong> Anthropic, PBC (United States) and Cloudflare, Inc. act as our
        processors for the assistant. <Placeholder label="Transfer mechanism for Anthropic and Cloudflare (counsel)" />
      </p>
      <p>
        <strong>Retention at Anthropic.</strong>{' '}
        <Placeholder label="How long Anthropic keeps assistant messages under its current commercial terms and DPA (owner and counsel)" />
      </p>
      <p>
        <strong>Legal basis.</strong> <Placeholder label="Legal basis for the assistant (counsel)" />
      </p>
      <p>To reach a person instead, email {assistantMail}.</p>
    </>
  );
}

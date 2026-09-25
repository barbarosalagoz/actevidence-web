import { LegalLayout } from '@/components/layout/LegalLayout';
import { Placeholder } from '@/components/ui/Placeholder';
import { site } from '@/config/site';

const mail = <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>;

export default function Page() {
  const a = site.legalEntity.address;
  return (
    <LegalLayout title="Privacy notice" updated="2026-09-25">
      <h2>Who is responsible</h2>
      <p>
        {site.legalEntity.relationship} The controller of personal data processed through this website is{' '}
        {site.legalEntity.name}, {a.street}, {a.locality}, {a.region}, {a.country}. Contact: {mail}.
      </p>
      <p>
        <Placeholder label="Company registration details (trade registry, tax number) if required" />
      </p>
      <p>
        <Placeholder label="EU representative under GDPR Article 27, if required" />
      </p>

      <h2>What we collect and why</h2>
      <h3>Review and workshop requests</h3>
      <p>
        When you use the request form, we receive the details you enter: name, work email, company, company website, AI
        product or system, where users encounter it, target markets, your message and your consent confirmation. We use
        them only to reply to your request and to discuss a possible review or workshop.
      </p>
      <p>
        Requests are stored in our database, hosted in the European Union, for the retention period below. They are
        never stored in your browser.
      </p>
      <p>
        <Placeholder label="Legal basis for processing request data (e.g. steps prior to a contract / legitimate interest)" />
      </p>
      <p>
        We keep request details for 12 months if no engagement follows. If you become a client, we keep the data related
        to your engagement (including review reports, findings and evidence) for the contract term plus 12 months. Scan
        data that is not part of an engagement is deleted after 6 months. Deletion runs automatically, and every
        deletion is recorded in our audit log without personal data.
      </p>

      <h3>Spam protection</h3>
      <p>
        The request form uses Cloudflare Turnstile to check that a person, not an automated script, is submitting it.
        Turnstile runs only on the contact page and processes technical signals from your browser. We also apply rate
        limits based on your IP address, which we store only as a keyed hash.
      </p>
      <p>
        <Placeholder label="Confirm Cloudflare Turnstile data processing description and link Cloudflare's privacy policy" />
      </p>

      <h3>Hosting and server logs</h3>
      <p>
        The website is delivered by Cloudflare. Our application server and database are hosted by Hetzner in the
        European Union. Both process technical data such as IP addresses to deliver the service and protect it.
      </p>
      <p>
        <Placeholder label="Hosting providers' processing terms, log retention and any international transfer basis" />
      </p>

      <h3>Analytics</h3>
      <p>This website does not use analytics or advertising tools.</p>

      <h2>Who receives your data</h2>
      <p>
        Our hosting and infrastructure providers, acting on our behalf. We do not sell your data or share it for
        marketing.
      </p>

      <h2>Your rights</h2>
      <p>
        Depending on the law that applies to you, you may have rights to access, correct, delete or restrict the use of
        your personal data, to object, and to complain to a data protection authority. To exercise them, write to {mail}
        .
      </p>
      <p>
        <Placeholder label="Applicable laws (GDPR / KVKK) and competent supervisory authorities" />
      </p>

      <h2>Changes</h2>
      <p>
        We will update this notice when our processing changes and show the date of the latest version on this page.
      </p>
    </LegalLayout>
  );
}

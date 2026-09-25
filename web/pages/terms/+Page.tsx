import { LegalLayout } from '@/components/layout/LegalLayout';
import { Placeholder } from '@/components/ui/Placeholder';
import { site } from '@/config/site';

export default function Page() {
  return (
    <LegalLayout title="Terms" updated="2026-09-25">
      <h2>About these terms</h2>
      <p>
        These terms apply to your use of actevidence.tech. The company that operates ActEvidence is named in our{' '}
        <a href="/legal/">legal notice</a>. Services such as reviews and workshops are provided under a separate written
        agreement.
      </p>
      <p>
        <Placeholder owner="counsel" label="Service agreement template reference and order of precedence" />
      </p>
      <h2>Nature of the services</h2>
      <p>
        ActEvidence provides education and technical readiness reviews about EU AI Act transparency obligations. Our
        services and website content are not legal advice, not a formal audit and not a certificate of compliance, and
        they do not determine whether any organisation complies with the law.
      </p>
      <h2>Website content</h2>
      <p>
        We aim to keep content accurate and show the date each article was last reviewed. The law and official guidance
        can change; always check the linked official sources. Examples on this site are illustrative and fictional
        unless stated otherwise.
      </p>
      <h2>Prices</h2>
      <p>
        Prices shown on the website are starting prices, subject to scope confirmation. The price for a specific
        engagement is confirmed in writing before work begins.
      </p>
      <p>
        <Placeholder owner="counsel" label="VAT / tax treatment of prices and invoicing terms" />
      </p>
      <h2>Liability</h2>
      <p>
        <Placeholder owner="counsel" label="Limitation of liability wording (requires legal review)" />
      </p>
      <h2>Governing law</h2>
      <p>
        <Placeholder owner="counsel" label="Governing law and jurisdiction" />
      </p>
      <h2>Contact</h2>
      <p>
        <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
      </p>
    </LegalLayout>
  );
}

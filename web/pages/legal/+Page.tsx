import { LegalEntityLine } from '@/components/legal/LegalEntityLine';
import { LegalLayout } from '@/components/layout/LegalLayout';
import { Placeholder } from '@/components/ui/Placeholder';
import { site } from '@/config/site';

export default function Page() {
  return (
    <LegalLayout title="Legal notice" updated="2026-09-25">
      <h2>Operator of this website</h2>
      <p>
        <LegalEntityLine />
      </p>
      <p>ActEvidence is a trading name of this company.</p>
      <p>
        Contact: <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
      </p>
      <h2>Company details</h2>
      <p>
        <Placeholder owner="owner" label="Company registration number and registry" />
      </p>
      <p>
        <Placeholder owner="owner" label="Tax or VAT identification number, if one must be shown" />
      </p>
      <p>
        <Placeholder owner="owner" label="Name of the managing director or authorised representative" />
      </p>
      <h2>Further information</h2>
      <p>
        <Placeholder
          owner="counsel"
          label="Which legal-notice items the laws of the EU countries this site targets require, and whether a person responsible for editorial content must be named"
        />
      </p>
      <p>
        How we handle personal data is described in the <a href="/privacy/">privacy notice</a>.
      </p>
    </LegalLayout>
  );
}

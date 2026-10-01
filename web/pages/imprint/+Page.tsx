import { LegalLayout } from '@/components/layout/LegalLayout';
import { site } from '@/config/site';
import { useCopy } from '@/i18n';
import s from './page.module.css';

export default function Page() {
  const { ui } = useCopy();
  const e = site.legalEntity;
  const a = e.address;
  return (
    <LegalLayout title="Imprint" updated="2026-09-26">
      <p>{ui.footer.brandOf}</p>
      <dl className={s.facts}>
        <dt>Legal entity</dt>
        <dd>{e.name}</dd>
        <dt>Registered address</dt>
        <dd>
          {a.street}, {a.locality}, {a.region}, {a.country}
        </dd>
        <dt>MERSIS number</dt>
        <dd className="mono">{e.mersis}</dd>
        <dt>Email</dt>
        <dd>
          <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
        </dd>
      </dl>
    </LegalLayout>
  );
}

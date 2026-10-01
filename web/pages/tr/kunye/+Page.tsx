import { LegalLayout } from '@/components/layout/LegalLayout';
import { site } from '@/config/site';
import { useCopy } from '@/i18n';
import s from '../../imprint/page.module.css';

// Same facts as pages/imprint/+Page.tsx. Fields we do not have are left out, not filled in.
export default function Page() {
  const { ui } = useCopy();
  const e = site.legalEntity;
  const a = e.address;
  return (
    <LegalLayout title="Künye" updated="2026-09-30">
      <p>{ui.footer.brandOf}</p>
      <dl className={s.facts}>
        <dt>Şirket unvanı</dt>
        <dd>{e.name}</dd>
        <dt>Kayıtlı adres</dt>
        <dd>
          {a.street}, {a.locality}, {a.region}, {a.country}
        </dd>
        <dt>MERSİS numarası</dt>
        <dd className="mono">{e.mersis}</dd>
        <dt>E-posta</dt>
        <dd>
          <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
        </dd>
      </dl>
    </LegalLayout>
  );
}

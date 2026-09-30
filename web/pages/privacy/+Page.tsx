import { LegalLayout } from '@/components/layout/LegalLayout';
import { site } from '@/config/site';
import { useCopy } from '@/i18n';

const mail = <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>;

// Describes the site as deployed: static pages, no form, no API. Update before PUBLIC_ENV__CONTACT_FORM=1.
export default function Page() {
  const { ui } = useCopy();
  const a = site.legalEntity.address;
  return (
    <LegalLayout title="Privacy notice" updated="2026-09-30">
      <h2>Who is responsible</h2>
      <p>
        {ui.footer.brandOf} The controller is {site.legalEntity.name}, {a.street}, {a.locality}, {a.region}, {a.country}
        . Contact: {mail}.
      </p>

      <h2>Visiting this website</h2>
      <p>
        This website sets no cookies and stores nothing in your browser. It uses no analytics, no advertising and no
        tracking, and it loads nothing from third parties. It has no forms.
      </p>
      <p>
        The pages are delivered by Cloudflare, which necessarily processes technical data such as your IP address to
        deliver them and protect the site. We do not keep access logs of our own.
      </p>

      <h2>If you email us</h2>
      <p>
        If you write to {mail}, we receive your email address, your name if you include it, and whatever you write. We
        use it only to reply to you. Our email runs on Google Workspace. Google processes it on our behalf as our
        processor, and may store and process it on servers outside Türkiye and outside the European Union. We keep your
        email only as long as we need it to reply and to follow up on your request, then delete it.
      </p>
      <p>We do not sell your data or use it for marketing.</p>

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

import { LegalLayout } from '@/components/layout/LegalLayout';
import { useRoutes } from '@/i18n';

export default function Page() {
  const to = useRoutes();
  return (
    <LegalLayout title="Cookies" updated="2026-09-26">
      <h2>Summary</h2>
      <p>
        This website sets no cookies and uses no local storage, session storage or similar technologies. It uses no
        analytics, no advertising and no tracking, and it loads nothing from third parties. There is nothing to consent
        to, so there is no cookie banner.
      </p>
      <h2>Changes</h2>
      <p>
        If we add cookies or similar technologies, we will update this page first and ask for consent where required.
      </p>
      <p>
        More about how we handle personal data: <a href={to('privacy')}>privacy notice</a>.
      </p>
    </LegalLayout>
  );
}

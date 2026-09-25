import { LegalLayout } from '@/components/layout/LegalLayout';
import { Placeholder } from '@/components/ui/Placeholder';

export default function Page() {
  return (
    <LegalLayout title="Cookies" updated="2026-09-25">
      <h2>Summary</h2>
      <p>
        The ActEvidence website does not set its own cookies, does not use analytics and does not use advertising or
        tracking technologies. It does not store form submissions in your browser.
      </p>
      <h2>Spam protection on the contact page</h2>
      <p>
        The contact page loads Cloudflare Turnstile to protect the request form from spam. Turnstile is loaded only
        after you start filling in the form.
      </p>
      <p>
        <Placeholder label="Confirm whether Turnstile or Cloudflare set any cookies or local storage on this site, and list them" />
      </p>
      <h2>Changes</h2>
      <p>
        If we add cookies or similar technologies, we will update this page first and ask for consent where required.
      </p>
    </LegalLayout>
  );
}

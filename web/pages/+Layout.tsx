import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { useCopy } from '@/i18n';
import '@/styles/fonts.css';
import '@/styles/global.css';

export default function Layout({ children }: { children: ReactNode }) {
  const { ui } = useCopy();
  return (
    <>
      <a className="skip-link" href="#main">
        {ui.skipLink}
      </a>
      <SiteHeader />
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <SiteFooter />
    </>
  );
}

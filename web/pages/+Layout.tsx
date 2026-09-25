import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import '@/styles/fonts.css';
import '@/styles/global.css';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <SiteFooter />
      {/* Without JavaScript a plain link to /assistant/; /chat/loader.js turns it into the chat button. */}
      <a className="chat-launcher" href="/assistant/" data-chat-launcher="">
        Ask our AI assistant
      </a>
    </>
  );
}

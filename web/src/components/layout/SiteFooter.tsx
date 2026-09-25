import { Logo } from '@/components/brand/Logo';
import { LegalEntityLine } from '@/components/legal/LegalEntityLine';
import { nav, site } from '@/config/site';
import s from './SiteFooter.module.css';

export function SiteFooter() {
  return (
    <footer className={`${s.siteFooter} on-dark`}>
      <div className={`container ${s.siteFooterGrid}`}>
        <div>
          <Logo theme="dark" />
          <p className={s.siteFooterTagline}>{site.tagline}</p>
          <p className={s.siteFooterNote}>
            Independent education and technical readiness reviews on EU AI Act transparency. Not legal advice, not a
            formal audit and not a compliance certificate.
          </p>
        </div>
        <nav aria-label="Footer">
          <h2 className={s.siteFooterHeading}>Services</h2>
          <ul className="plain-list">
            {nav.map((item) => (
              <li key={item.href}>
                <a href={item.href}>{item.label}</a>
              </li>
            ))}
            <li>
              <a href="/contact/">Contact</a>
            </li>
          </ul>
        </nav>
        <div>
          <h2 className={s.siteFooterHeading}>Legal</h2>
          <ul className="plain-list">
            <li>
              <a href="/privacy/">Privacy notice</a>
            </li>
            <li>
              <a href="/cookies/">Cookies</a>
            </li>
            <li>
              <a href="/terms/">Terms</a>
            </li>
            <li>
              <a href="/legal/">Legal notice</a>
            </li>
            <li>
              <a href="/assistant/how-it-works/">How our AI assistant works</a>
            </li>
          </ul>
        </div>
        <div>
          <h2 className={s.siteFooterHeading}>Contact</h2>
          <p>
            <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
          </p>
        </div>
      </div>
      <div className={`container ${s.siteFooterBase}`}>
        <p>
          © {new Date().getUTCFullYear()} {site.name}. Not affiliated with the European Commission.
        </p>
        <p className={s.siteFooterLegal}>
          <LegalEntityLine />
        </p>
      </div>
    </footer>
  );
}

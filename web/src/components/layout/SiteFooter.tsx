import { Logo } from '@/components/brand/Logo';
import { assistantEnabled } from '@/config/features';
import { nav, site } from '@/config/site';
import s from './SiteFooter.module.css';

export function SiteFooter() {
  const a = site.legalEntity.address;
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
              <a href="/imprint/">Imprint</a>
            </li>
          </ul>
        </div>
        <div>
          <h2 className={s.siteFooterHeading}>Contact</h2>
          <p>
            <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
          </p>
          {assistantEnabled && (
            <p>
              {/* A plain link: no script on marketing pages. The assistant lives on /assistant/ only. */}
              <a href="/assistant/">Ask our AI assistant</a>
            </p>
          )}
          <address>
            {site.legalEntity.relationship}
            <br />
            {a.street}, {a.locality}, {a.region}, {a.country}
          </address>
        </div>
      </div>
      <div className={`container ${s.siteFooterBase}`}>
        <p>
          © {new Date().getUTCFullYear()} {site.legalEntity.name} ActEvidence is not affiliated with the European
          Commission.
        </p>
      </div>
    </footer>
  );
}

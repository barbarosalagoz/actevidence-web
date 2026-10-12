import { Logo } from '@/components/brand/Logo';
import { site } from '@/config/site';
import { useCopy, useRoutes } from '@/i18n';
import { LanguageLink } from './LanguageLink';
import s from './SiteFooter.module.css';
import { FOOTER_NAV } from './SiteHeader';

export function SiteFooter() {
  const a = site.legalEntity.address;
  const { nav, footer, tagline } = useCopy().ui;
  const to = useRoutes();
  return (
    <footer className={`${s.siteFooter} on-dark`}>
      <div className={`container ${s.siteFooterGrid}`}>
        <div>
          <Logo theme="dark" />
          <p className={s.siteFooterTagline}>{tagline}</p>
          <p className={s.siteFooterNote}>
            {footer.intro} {footer.disclaimer}
          </p>
        </div>
        <nav aria-label={nav.footer}>
          <h2 className={s.siteFooterHeading}>{footer.services}</h2>
          <ul className="plain-list">
            {FOOTER_NAV.map((key) => (
              <li key={key}>
                <a href={to(key)}>{nav[key]}</a>
              </li>
            ))}
            <li>
              <a href={to('contact')}>{nav.contact}</a>
            </li>
          </ul>
        </nav>
        <div>
          <h2 className={s.siteFooterHeading}>{footer.legal}</h2>
          <ul className="plain-list">
            <li>
              <a href={to('privacy')}>{footer.privacy}</a>
            </li>
            <li>
              <a href={to('cookies')}>{footer.cookies}</a>
            </li>
            <li>
              <a href={to('imprint')}>{footer.imprint}</a>
            </li>
            <li>
              <LanguageLink />
            </li>
          </ul>
        </div>
        <div>
          <h2 className={s.siteFooterHeading}>{footer.contact}</h2>
          <p>
            <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
          </p>
          <address>
            {footer.brandOf}
            <br />
            {a.street}, {a.locality}, {a.region}, {a.country}
          </address>
        </div>
      </div>
      <div className={`container ${s.siteFooterBase}`}>
        <p>
          © {new Date().getUTCFullYear()} {site.legalEntity.name} {footer.notAffiliated}
        </p>
      </div>
    </footer>
  );
}

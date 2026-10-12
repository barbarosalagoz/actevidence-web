import { usePageContext } from 'vike-react/usePageContext';
import { Logo } from '@/components/brand/Logo';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { useCopy, useRoutes } from '@/i18n';
import type { RouteKey } from '@/i18n/routes';
import { canonicalPath } from '@/lib/meta';
import { LanguageLink } from './LanguageLink';
import s from './SiteHeader.module.css';

type NavKey = Exclude<RouteKey, 'home' | 'contact' | 'privacy' | 'cookies' | 'imprint'>;

export const NAV: readonly NavKey[] = ['training', 'partnerships', 'review', 'pricing', 'about'];
export const FOOTER_NAV: readonly NavKey[] = [...NAV, 'sampleReport', 'resources'];

export function SiteHeader() {
  const path = canonicalPath(usePageContext().urlPathname);
  const { nav, homeLabel } = useCopy().ui;
  const to = useRoutes();
  const current = (href: string) => (path.startsWith(href) ? 'page' : undefined);
  const links = (keys: readonly NavKey[]) =>
    keys.map((key) => (
      <li key={key}>
        <a href={to(key)} aria-current={current(to(key))}>
          {nav[key]}
        </a>
      </li>
    ));
  return (
    <header className={s.siteHeader}>
      <div className={`container ${s.siteHeaderInner}`}>
        <a href={to('home')} className={s.siteHeaderHome} aria-label={homeLabel}>
          <Logo />
        </a>
        <nav className={`${s.siteNav} ${s.siteNavWide}`} aria-label={nav.main}>
          <ul>{links(NAV)}</ul>
          <LanguageLink className={s.siteNavLang} />
          <ButtonLink href={to('contact')}>{nav.cta}</ButtonLink>
        </nav>
        {/* <details> keeps the mobile menu working without JavaScript. */}
        <details className={`${s.siteNav} ${s.siteNavCompact}`}>
          <summary aria-label={nav.menu}>
            <span className={s.siteNavBurger} aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span>{nav.menu}</span>
          </summary>
          <nav aria-label={nav.mobile}>
            <ul>
              {links(FOOTER_NAV)}
              <li>
                <a href={to('contact')} aria-current={current(to('contact'))}>
                  {nav.contact}
                </a>
              </li>
              <li>
                <LanguageLink />
              </li>
            </ul>
            <ButtonLink href={to('contact')}>{nav.cta}</ButtonLink>
          </nav>
        </details>
      </div>
    </header>
  );
}

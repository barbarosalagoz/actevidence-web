import { usePageContext } from 'vike-react/usePageContext';
import { Logo } from '@/components/brand/Logo';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { nav } from '@/config/site';
import s from './SiteHeader.module.css';

export function SiteHeader() {
  const path = usePageContext().urlPathname;
  const current = (href: string) => (path === href || (href !== '/' && path.startsWith(href)) ? 'page' : undefined);
  const links = nav.map((item) => (
    <li key={item.href}>
      <a href={item.href} aria-current={current(item.href)}>
        {item.label}
      </a>
    </li>
  ));
  return (
    <header className={s.siteHeader}>
      <div className={`container ${s.siteHeaderInner}`}>
        <a href="/" className={s.siteHeaderHome} aria-label="ActEvidence home">
          <Logo />
        </a>
        <nav className={`${s.siteNav} ${s.siteNavWide}`} aria-label="Main">
          <ul>{links}</ul>
          <ButtonLink href="/contact/">Request a review</ButtonLink>
        </nav>
        {/* <details> keeps the mobile menu working without JavaScript. */}
        <details className={`${s.siteNav} ${s.siteNavCompact}`}>
          <summary aria-label="Menu">
            <span className={s.siteNavBurger} aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span>Menu</span>
          </summary>
          <nav aria-label="Main (mobile)">
            <ul>
              {links}
              <li>
                <a href="/contact/" aria-current={current('/contact/')}>
                  Contact
                </a>
              </li>
            </ul>
            <ButtonLink href="/contact/">Request a review</ButtonLink>
          </nav>
        </details>
      </div>
    </header>
  );
}

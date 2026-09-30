import { usePageContext } from 'vike-react/usePageContext';
import { useCopy } from '@/i18n';
import { type Locale, alternates, route } from '@/i18n/routes';

/** A plain link to the same page in the other language (its home page when this page has no translation).
 * No script, no cookie and no redirect: the address alone decides the language. */
export function LanguageLink({ className }: { className?: string | undefined }) {
  const { languageSwitch } = useCopy().ui;
  const other = languageSwitch.lang as Locale;
  const href = alternates(usePageContext().urlPathname)?.[other] ?? route('home', other);
  return (
    <a href={href} lang={other} hrefLang={other} className={className}>
      {languageSwitch.label}
    </a>
  );
}

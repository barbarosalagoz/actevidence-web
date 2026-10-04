import { usePageContext } from 'vike-react/usePageContext';
import { site } from '@/config/site';
import { useCopy } from '@/i18n';
import { DEFAULT_LOCALE, LOCALES, alternates } from '@/i18n/routes';
import { canonicalPath } from '@/lib/meta';

const abs = (path: string) => new URL(path, site.url).href;

/** Site-wide head tags. vike-react adds <title>, description and og:title/description/image from page config. */
export default function Head() {
  const ctx = usePageContext();
  const { ui } = useCopy();
  const canonical = abs(canonicalPath(ctx.urlPathname));
  // Pages that exist in both languages name each other, and English is the default for everyone else.
  const alt = ctx.is404 ? undefined : alternates(ctx.urlPathname);
  return (
    <>
      {!ctx.is404 && <link rel="canonical" href={canonical} />}
      {alt && LOCALES.map((l) => <link key={l} rel="alternate" hrefLang={l} href={abs(alt[l])} />)}
      {alt && <link rel="alternate" hrefLang="x-default" href={abs(alt[DEFAULT_LOCALE])} />}
      {ctx.config.noindex && <meta name="robots" content="noindex" />}
      <meta name="theme-color" content="#F5F3EC" media="(prefers-color-scheme: light)" />
      <meta name="theme-color" content="#0E1726" media="(prefers-color-scheme: dark)" />
      <meta name="referrer" content="strict-origin-when-cross-origin" />
      <link rel="icon" href="/favicon.ico" sizes="32x32" />
      <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
      <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
      <link rel="manifest" href="/site.webmanifest" />
      <link rel="sitemap" href="/sitemap.xml" />
      <meta property="og:site_name" content={site.name} />
      <meta property="og:type" content={ctx.config.ogType ?? 'website'} />
      <meta property="og:url" content={canonical} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={ui.ogImageAlt} />
      <meta property="og:locale" content={ui.ogLocale} />
    </>
  );
}

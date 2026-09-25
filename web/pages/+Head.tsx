import { usePageContext } from 'vike-react/usePageContext';
import { site } from '@/config/site';
import { canonicalPath } from '@/lib/meta';

/** Site-wide head tags. vike-react adds <title>, description and og:title/description/image from page config. */
export default function Head() {
  const ctx = usePageContext();
  const canonical = new URL(canonicalPath(ctx.urlPathname), site.url).href;
  return (
    <>
      {!ctx.is404 && <link rel="canonical" href={canonical} />}
      {ctx.config.noindex && <meta name="robots" content="noindex" />}
      <meta name="theme-color" content="#F5F3EC" />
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
      <meta property="og:image:alt" content="ActEvidence: Make AI transparency visible." />
      <meta property="og:locale" content="en_GB" />
      {/* The only script on HTML-only pages: size-budgeted and storage-free (scripts/assistant-budget.mjs). */}
      <script type="module" src="/chat/loader.js" />
    </>
  );
}

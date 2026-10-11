import { useData } from 'vike-react/useData';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Callout } from '@/components/ui/Callout';
import { useCopy, useLocale, useRoutes } from '@/i18n';
import { formatDate } from '@/lib/dates';
import type { Data } from './+data';
import s from './page.module.css';

export default function Page() {
  const d = useData<Data>();
  const { resources, ui } = useCopy();
  const c = resources.article;
  const to = useRoutes();
  // The official sources are English pages: on a page in another language their titles are marked as English.
  const sourceLang = useLocale() === 'en' ? undefined : 'en';
  const date = (iso: string) => formatDate(iso, ui.dateLocale);
  return (
    <article className={`container ${s.article}`} aria-labelledby="article-title">
      <header className={s.articleHeader}>
        <p className="eyebrow">
          <a href={to('resources')}>{c.breadcrumb}</a>
        </p>
        <h1 id="article-title">{d.title}</h1>
        <p className="lede">{d.description}</p>
        <dl className={`mono ${s.articleDates}`}>
          <div>
            <dt>{c.lastReviewed}</dt>
            <dd>
              <time dateTime={d.lastReviewed}>{date(d.lastReviewed)}</time>
            </dd>
          </div>
          <div>
            <dt>{c.published}</dt>
            <dd>
              <time dateTime={d.published}>{date(d.published)}</time>
            </dd>
          </div>
          <div>
            <dt>{c.by}</dt>
            <dd>{d.authors.join(', ')}</dd>
          </div>
        </dl>
      </header>

      {/* Trusted, repository-authored Markdown rendered at build time. */}
      <div className="prose" dangerouslySetInnerHTML={{ __html: d.html }} />

      {d.sources.length > 0 && (
        <section className={s.articleSources} aria-labelledby="sources-title" data-sources>
          <h2 id="sources-title">{ui.sources.title}</h2>
          <ol>
            {d.sources.map((x) => (
              <li key={x.url}>
                <a href={x.url} rel="noopener" hrefLang="en" lang={sourceLang}>
                  {x.title}
                </a>
                <span className={`mono ${s.articleSourceMeta}`}>
                  <span lang={sourceLang}>{x.publisher}</span>
                  {x.updated && (
                    <>
                      {' '}
                      · {ui.sources.updated} {date(x.updated)}
                    </>
                  )}{' '}
                  · {ui.sources.accessed} {date(x.accessed)}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <Callout title={c.callout.title} tone="limits" headingLevel={2}>
        <p>{c.callout.text}</p>
      </Callout>

      <div className={s.articleCta}>
        <ButtonLink href={`${to('contact')}?topic=review#review-inquiry`}>{c.cta.review}</ButtonLink>
        <ButtonLink href={to('training')} variant="secondary">
          {c.cta.training}
        </ButtonLink>
      </div>
    </article>
  );
}

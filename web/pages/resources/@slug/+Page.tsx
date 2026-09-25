import { useData } from 'vike-react/useData';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Callout } from '@/components/ui/Callout';
import { formatDate } from '@/lib/dates';
import type { Data } from './+data';
import s from './page.module.css';

export default function Page() {
  const d = useData<Data>();
  return (
    <article className={`container ${s.article}`} aria-labelledby="article-title">
      <header className={s.articleHeader}>
        <p className="eyebrow">
          <a href="/resources/">Resources</a>
        </p>
        <h1 id="article-title">{d.title}</h1>
        <p className="lede">{d.description}</p>
        <dl className={`mono ${s.articleDates}`}>
          <div>
            <dt>Last reviewed</dt>
            <dd>
              <time dateTime={d.lastReviewed}>{formatDate(d.lastReviewed)}</time>
            </dd>
          </div>
          <div>
            <dt>Published</dt>
            <dd>
              <time dateTime={d.published}>{formatDate(d.published)}</time>
            </dd>
          </div>
          <div>
            <dt>By</dt>
            <dd>{d.authors.join(', ')}</dd>
          </div>
        </dl>
      </header>

      {/* Trusted, repository-authored Markdown rendered at build time. */}
      <div className="prose" dangerouslySetInnerHTML={{ __html: d.html }} />

      {d.sources.length > 0 && (
        <section className={s.articleSources} aria-labelledby="sources-title" data-sources>
          <h2 id="sources-title">Official sources</h2>
          <ol>
            {d.sources.map((x) => (
              <li key={x.url}>
                <a href={x.url} rel="noopener" hrefLang="en">
                  {x.title}
                </a>
                <span className={`mono ${s.articleSourceMeta}`}>
                  {x.publisher}
                  {x.updated && <> · page updated {formatDate(x.updated)}</>} · accessed {formatDate(x.accessed)}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <Callout title="Not legal advice" tone="limits" headingLevel={2}>
        <p>
          This article is educational. It explains the text of Article 50 and official European Commission material as
          of the review date above. It does not assess any specific system and is not legal advice.
        </p>
      </Callout>

      <div className={s.articleCta}>
        <ButtonLink href="/contact/?topic=review">Request an Article 50 review</ButtonLink>
        <ButtonLink href="/team-training/" variant="secondary">
          Team training
        </ButtonLink>
      </div>
    </article>
  );
}

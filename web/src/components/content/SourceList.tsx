import { type OfficialSourceId, officialSources } from '@/config/site';
import { useCopy } from '@/i18n';
import { formatDate } from '@/lib/dates';
import s from './SourceList.module.css';

/** The official sources are English pages; their titles stay in English and carry hreflang="en". */
export function SourceList(props: { ids?: readonly OfficialSourceId[]; headingId?: string; title?: string }) {
  const { sources: t, dateLocale } = useCopy().ui;
  const { ids, headingId = 'official-sources', title = t.title } = props;
  const sources = ids ? officialSources.filter((x) => ids.includes(x.id)) : officialSources;
  return (
    <div>
      <h2 id={headingId} className={s.sourcesTitle}>
        {title}
      </h2>
      <ul className="plain-list">
        {sources.map((x) => (
          <li key={x.id} className={s.sourcesItem}>
            <a href={x.url} rel="noopener" hrefLang="en" lang="en">
              {x.title}
            </a>
            <span className={`mono ${s.sourcesMeta}`}>
              <span lang="en">{x.publisher}</span>
              {'updated' in x && (
                <>
                  {' '}
                  · {t.updated} {formatDate(x.updated, dateLocale)}
                </>
              )}{' '}
              · {t.accessed} {formatDate(x.accessed, dateLocale)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

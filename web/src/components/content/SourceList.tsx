import { type OfficialSourceId, officialSources } from '@/config/site';
import { formatDate } from '@/lib/dates';
import s from './SourceList.module.css';

export function SourceList(props: { ids?: readonly OfficialSourceId[]; headingId?: string; title?: string }) {
  const { ids, headingId = 'official-sources', title = 'Official sources' } = props;
  const sources = ids ? officialSources.filter((x) => ids.includes(x.id)) : officialSources;
  return (
    <div>
      <h2 id={headingId} className={s.sourcesTitle}>
        {title}
      </h2>
      <ul className="plain-list">
        {sources.map((x) => (
          <li key={x.id} className={s.sourcesItem}>
            <a href={x.url} rel="noopener" hrefLang="en">
              {x.title}
            </a>
            <span className={`mono ${s.sourcesMeta}`}>
              {x.publisher}
              {'updated' in x && <> · page updated {formatDate(x.updated)}</>} · accessed {formatDate(x.accessed)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

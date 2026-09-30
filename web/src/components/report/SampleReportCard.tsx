import { IllustrativeLabel } from '@/components/ui/IllustrativeLabel';
import { StatusPill } from '@/components/ui/StatusPill';
import { useCopy, useRoutes } from '@/i18n';
import type { Status } from '@/lib/status';
import s from './SampleReportCard.module.css';

// The finding IDs and statuses are the same in every language; the texts are in home.reportCard.rows.
const rows: { id: string; status: Status }[] = [
  { id: 'AE-F-01', status: 'missing' },
  { id: 'AE-F-02', status: 'review' },
  { id: 'AE-F-03', status: 'missing' },
  { id: 'AE-F-06', status: 'done' },
];

/** Compact, clearly labelled illustrative report preview for the home hero. */
export function SampleReportCard() {
  const c = useCopy().home.reportCard;
  const to = useRoutes();
  return (
    <figure className={s.reportCard} aria-labelledby="report-card-caption">
      <div className={s.reportCardTop}>
        <IllustrativeLabel />
        <span className={`mono ${s.reportCardId}`}>AE-SAMPLE-0001</span>
      </div>
      <p className={s.reportCardTitle}>{c.title}</p>
      <p className={`mono ${s.reportCardMeta}`}>{c.meta}</p>
      <ul className={`plain-list ${s.reportCardRows}`}>
        {rows.map((r, i) => (
          <li key={r.id}>
            <span className={`mono ${s.reportCardRid}`}>{r.id}</span>
            <span>{c.rows[i]}</span>
            <StatusPill status={r.status} />
          </li>
        ))}
      </ul>
      <figcaption id="report-card-caption" className={s.reportCardCaption}>
        {c.caption} <a href={to('sampleReport')}>{c.captionLink}</a>.
      </figcaption>
    </figure>
  );
}

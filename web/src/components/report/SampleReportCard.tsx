import { IllustrativeLabel } from '@/components/ui/IllustrativeLabel';
import { useCopy, useRoutes } from '@/i18n';
import s from './SampleReportCard.module.css';

/** Compact, clearly labelled illustrative report preview for the home hero: the finding fields of the
 * real report (report/src/actevidence_report/locales), with fictional values from home.reportCard.rows. */
export function SampleReportCard() {
  const c = useCopy().home.reportCard;
  const to = useRoutes();
  return (
    <figure className={s.reportCard} aria-labelledby="report-card-caption">
      <div className={s.reportCardTop}>
        <IllustrativeLabel />
        <span className={`mono ${s.reportCardId}`}>trn_01</span>
      </div>
      <p className={s.reportCardTitle}>{c.title}</p>
      <p className={`mono ${s.reportCardMeta}`}>{c.meta}</p>
      <ul className={`plain-list ${s.reportCardRows}`}>
        {c.rows.map(([label, value]) => (
          <li key={label}>
            <span>{label}</span>
            <span className={`mono ${s.reportCardValue}`}>{value}</span>
          </li>
        ))}
      </ul>
      <figcaption id="report-card-caption" className={s.reportCardCaption}>
        {c.caption} <a href={to('sampleReport')}>{c.captionLink}</a>.
      </figcaption>
    </figure>
  );
}

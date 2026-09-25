import { IllustrativeLabel } from '@/components/ui/IllustrativeLabel';
import { StatusPill } from '@/components/ui/StatusPill';
import type { Status } from '@/lib/status';
import s from './SampleReportCard.module.css';

const rows: { id: string; text: string; status: Status }[] = [
  { id: 'AE-F-01', text: 'AI disclosed in the first message', status: 'missing' },
  { id: 'AE-F-02', text: 'Disclosure clear and distinguishable', status: 'review' },
  { id: 'AE-F-03', text: 'Consistent on web and in the app', status: 'missing' },
  { id: 'AE-F-06', text: 'Emotion recognition: not used', status: 'done' },
];

/** Compact, clearly labelled illustrative report preview for the home hero. */
export function SampleReportCard() {
  return (
    <figure className={s.reportCard} aria-labelledby="report-card-caption">
      <div className={s.reportCardTop}>
        <IllustrativeLabel />
        <span className={`mono ${s.reportCardId}`}>AE-SAMPLE-0001</span>
      </div>
      <p className={s.reportCardTitle}>Help-centre chat assistant</p>
      <p className={`mono ${s.reportCardMeta}`}>Example Retail (fictional) · Web + iOS · Deployer, possibly provider</p>
      <ul className={`plain-list ${s.reportCardRows}`}>
        {rows.map((r) => (
          <li key={r.id}>
            <span className={`mono ${s.reportCardRid}`}>{r.id}</span>
            <span>{r.text}</span>
            <StatusPill status={r.status} />
          </li>
        ))}
      </ul>
      <figcaption id="report-card-caption" className={s.reportCardCaption}>
        Illustrative example with fictional data. <a href="/sample-report/">See the full sample report</a>.
      </figcaption>
    </figure>
  );
}

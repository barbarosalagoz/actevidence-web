import { Fragment } from 'react';
import { useCopy } from '@/i18n';
import { StatusPill } from '@/components/ui/StatusPill';
import type { Finding } from '@/i18n/en/sample-report';
import s from './FindingsTable.module.css';

export function FindingsTable({ findings }: { findings: Finding[] }) {
  const { labels, priority } = useCopy().sampleReport;
  return (
    <ol className="plain-list">
      {findings.map((f) => (
        <li key={f.id} className={s.finding} id={f.id.toLowerCase()}>
          <div className={s.findingHead}>
            <span className={`mono ${s.findingId}`}>{f.id}</span>
            <StatusPill status={f.status} />
          </div>
          <h4 className={s.findingQ}>{f.question}</h4>
          <p className={s.findingObs}>{f.observation}</p>
          <dl className={s.findingMeta}>
            <div>
              <dt>{labels.basis}</dt>
              <dd>{f.basis}</dd>
            </div>
            <div>
              <dt>{labels.evidence}</dt>
              <dd>
                {f.evidence.map((e, i) => (
                  <Fragment key={e}>
                    {i > 0 && ', '}
                    <a href={`#${e.toLowerCase()}`}>{e}</a>
                  </Fragment>
                ))}
              </dd>
            </div>
            <div>
              <dt>{labels.priority}</dt>
              <dd>{priority[f.priority]}</dd>
            </div>
          </dl>
        </li>
      ))}
    </ol>
  );
}

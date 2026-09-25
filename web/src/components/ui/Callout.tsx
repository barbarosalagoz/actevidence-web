import type { ReactNode } from 'react';
import s from './Callout.module.css';

export function Callout(props: {
  title?: string;
  tone?: 'note' | 'limits';
  headingLevel?: 2 | 3;
  children: ReactNode;
}) {
  const { title, tone = 'note', headingLevel = 3, children } = props;
  const H = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <aside className={`${s.callout} ${tone === 'limits' ? s.calloutLimits : ''}`} aria-label={title}>
      {title && <H className={s.calloutTitle}>{title}</H>}
      <div className={s.calloutBody}>{children}</div>
    </aside>
  );
}

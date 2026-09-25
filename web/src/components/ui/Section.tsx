import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';
import s from './Section.module.css';

const tones = { paper: s.sectionPaper, white: s.sectionWhite, ink: s.sectionInk };

export function Section(props: {
  id?: string;
  tone?: 'paper' | 'white' | 'ink';
  labelledby?: string;
  className?: string;
  tight?: boolean;
  children: ReactNode;
}) {
  const { id, tone = 'paper', labelledby, className, tight = false, children } = props;
  return (
    <section
      id={id}
      aria-labelledby={labelledby}
      className={cx(s.section, tones[tone], tone === 'ink' && 'on-dark', tight && s.sectionTight, className)}
    >
      <div className="container">{children}</div>
    </section>
  );
}

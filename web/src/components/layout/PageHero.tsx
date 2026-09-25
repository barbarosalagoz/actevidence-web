import type { ReactNode } from 'react';
import s from './PageHero.module.css';

export function PageHero({
  eyebrow,
  title,
  lede,
  children,
}: {
  eyebrow: string;
  title: string;
  lede?: string;
  children?: ReactNode;
}) {
  return (
    <section className={s.pageHero} aria-labelledby="page-title">
      <div className="container">
        <p className="eyebrow">{eyebrow}</p>
        <h1 id="page-title">{title}</h1>
        {lede && <p className="lede">{lede}</p>}
        {children}
      </div>
    </section>
  );
}

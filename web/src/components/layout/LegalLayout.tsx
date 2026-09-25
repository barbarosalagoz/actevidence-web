import type { ReactNode } from 'react';
import { formatDate } from '@/lib/dates';
import s from './LegalLayout.module.css';

export function LegalLayout({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <article className={`container ${s.legal}`} aria-labelledby="legal-title">
      <header>
        <p className="eyebrow">Legal · Draft</p>
        <h1 id="legal-title">{title}</h1>
        <p className={s.draft} role="note">
          <strong>Draft pending legal review.</strong> This text is an editable draft. It has not been approved by a
          lawyer and must not be relied on as final. Items marked “Placeholder” must be completed before launch.
        </p>
        <p className={`mono ${s.legalDate}`}>Draft last edited {formatDate(updated)}</p>
      </header>
      <div className="prose">{children}</div>
    </article>
  );
}

import type { ReactNode } from 'react';
import { useCopy } from '@/i18n';
import { formatDate } from '@/lib/dates';
import s from './LegalLayout.module.css';

export function LegalLayout({
  title,
  updated,
  draft = false,
  children,
}: {
  title: string;
  updated: string;
  /** Unreviewed text: shows the draft banner. Draft pages stay out of the navigation and the sitemap. */
  draft?: boolean;
  children: ReactNode;
}) {
  const { legal, dateLocale } = useCopy().ui;
  return (
    <article className={`container ${s.legal}`} aria-labelledby="legal-title">
      <header>
        <p className="eyebrow">{draft ? legal.draftEyebrow : legal.eyebrow}</p>
        <h1 id="legal-title">{title}</h1>
        {draft && (
          <p className={s.draft} role="note">
            <strong>Draft pending legal review.</strong> This text is an editable draft. It has not been approved by a
            lawyer and must not be relied on as final. Items marked “Placeholder” must be completed before launch.
          </p>
        )}
        <p className={`mono ${s.legalDate}`}>
          {draft ? legal.draftUpdated : legal.updated} {formatDate(updated, dateLocale)}
        </p>
      </header>
      <div className="prose">{children}</div>
    </article>
  );
}

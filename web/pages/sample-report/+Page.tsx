import { PageHero } from '@/components/layout/PageHero';
import { FictionalBadge } from '@/components/report/FictionalBadge';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { priceOf } from '@/config/pricing';
import { useCopy, useLocale, useRoutes } from '@/i18n';
import s from './page.module.css';

function SectionTitle({ id, n, children }: { id: string; n: number; children: string }) {
  return (
    <h3 id={id}>
      <span className="mono">{n}</span> {children}
    </h3>
  );
}

function Rows({ rows, label }: { rows: readonly (readonly string[])[]; label: string }) {
  return (
    <dl className={s.reportSummary} aria-label={label}>
      {rows.map(([k = '', v = '']) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd className={/^[0-9a-f-]{32,}$|^\d+$|SHA-256|^\d{4}-\d{2}-\d{2}/.test(v) ? 'mono' : undefined}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

// The page mirrors the released PDF (report/src/actevidence_report/render.py): cover, report details,
// method, scope and limitations, findings, evidence, and the footer every page carries.
export default function Page() {
  const { sampleReport: r, ui } = useCopy();
  const to = useRoutes();
  const review = priceOf(useLocale(), 'review');
  const l = r.labels;
  const toc: [string, string][] = [
    ['details', r.details.title],
    ['method', r.method.title],
    ['limitations', r.limitations.title],
    ['findings', r.findings.title],
    ['evidence', r.evidence.title],
  ];
  // The amount lives in src/config/pricing.ts only; the copy holds the sentence around it.
  const priceLine = r.cta.price.replace('{price}', review.price).replace('{unit}', review.unit ?? '');

  return (
    <>
      <PageHero eyebrow={r.hero.eyebrow} title={r.hero.title} lede={r.hero.lede} />
      <div className={`container ${s.reportWrap}`}>
        <p className={s.banner} role="note">
          <strong>{l.bannerLead}</strong> {r.hero.banner}
        </p>

        <article className={s.report} aria-labelledby="report-title">
          <header className={s.reportHeader}>
            <FictionalBadge />
            <h2 id="report-title">{r.cover.title}</h2>
            <p className="muted">{r.cover.subtitle}</p>
            <p className={`mono ${s.coverLine}`}>{r.cover.status}</p>
            <p className={`mono ${s.coverLine}`}>{r.cover.dates}</p>
            <p className={`mono ${s.coverLine}`}>{r.cover.hash}</p>
          </header>

          <nav className={s.reportToc} aria-label={l.toc}>
            <ol>
              {toc.map(([id, title]) => (
                <li key={id}>
                  <a href={`#${id}`}>{title}</a>
                </li>
              ))}
            </ol>
          </nav>

          <section className={s.reportSection} aria-labelledby="details">
            <FictionalBadge />
            <SectionTitle id="details" n={1}>
              {r.details.title}
            </SectionTitle>
            <Rows rows={r.details.rows} label={r.details.title} />
            <p className="muted">{r.details.hashNote}</p>
          </section>

          <section className={s.reportSection} aria-labelledby="method">
            <SectionTitle id="method" n={2}>
              {r.method.title}
            </SectionTitle>
            <p>{r.method.text}</p>
          </section>

          <section className={s.reportSection} aria-labelledby="limitations">
            <SectionTitle id="limitations" n={3}>
              {r.limitations.title}
            </SectionTitle>
            <p>{r.limitations.text}</p>
          </section>

          <section className={s.reportSection} aria-labelledby="findings">
            <FictionalBadge />
            <SectionTitle id="findings" n={4}>
              {r.findings.title}
            </SectionTitle>
            <h4>{r.findings.heading}</h4>
            <Rows rows={r.findings.rows} label={r.findings.heading} />
          </section>

          <section className={s.reportSection} aria-labelledby="evidence">
            <FictionalBadge />
            <SectionTitle id="evidence" n={5}>
              {r.evidence.title}
            </SectionTitle>
            <ul className={`plain-list mono ${s.evidenceList}`}>
              {r.evidence.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>

          <footer className={`mono ${s.reportFooter}`}>
            <span>{ui.footer.disclaimer}</span>
            <span>{l.pageFooter} · 7c1f3a9e2b84d05f</span>
          </footer>
        </article>

        <div className={s.reportCta}>
          <h2>{r.cta.title}</h2>
          <p className="lede">
            {r.cta.lead} {priceLine}
          </p>
          <div className="btn-row">
            <ButtonLink href={`${to('contact')}?topic=review#review-inquiry`}>{r.cta.button}</ButtonLink>
            <ButtonLink href={to('review')} variant="secondary">
              {l.aboutReview}
            </ButtonLink>
          </div>
        </div>
      </div>
    </>
  );
}

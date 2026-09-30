import { PageHero } from '@/components/layout/PageHero';
import { FictionalBadge } from '@/components/report/FictionalBadge';
import { FindingsTable } from '@/components/report/FindingsTable';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { StatusPill } from '@/components/ui/StatusPill';
import { priceOf } from '@/config/pricing';
import { useCopy, useLocale, useRoutes } from '@/i18n';
import type { Status } from '@/lib/status';
import s from './page.module.css';

const statuses: Status[] = ['missing', 'review', 'done'];

function SectionTitle({ id, n, children }: { id: string; n: number; children: string }) {
  return (
    <h3 id={id}>
      <span className="mono">{n}</span> {children}
    </h3>
  );
}

export default function Page() {
  const { sampleReport: r } = useCopy();
  const to = useRoutes();
  const review = priceOf(useLocale(), 'review');
  const l = r.labels;
  const h = r.header;
  const col = l.evidenceColumns;

  const counts = statuses.map((status) => ({
    status,
    count: r.findings.items.filter((f) => f.status === status).length,
  }));
  const summary: [string, string, boolean][] = [
    [l.summary.reportId, h.reportId, true],
    [l.summary.client, h.client, false],
    [l.summary.system, h.system, false],
    [l.summary.channels, h.channels, false],
    [l.summary.markets, h.markets, false],
    [l.summary.reviewed, h.reviewed, false],
    [l.summary.version, h.version, true],
  ];
  const toc: [string, string][] = [
    ['scope', r.scope.title],
    ['flow', r.flow.title],
    ['findings', r.findings.title],
    ['evidence', r.evidence.title],
    ['actions', r.actions.title],
    ['call', r.call.title],
    ['limits', r.limits.title],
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
            <h2 id="report-title">
              {l.reportTitlePrefix} {h.system}
            </h2>
            <dl className={s.reportSummary}>
              {summary.map(([k, v, mono]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd className={mono ? 'mono' : undefined}>{v}</dd>
                </div>
              ))}
            </dl>
            <div className={s.reportCounts} aria-label={l.counts}>
              {counts.map((c) => (
                <span key={c.status} className={s.reportCount}>
                  <StatusPill status={c.status} /> <span className="mono">×{c.count}</span>
                </span>
              ))}
            </div>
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

          <section className={s.reportSection} aria-labelledby="scope">
            <FictionalBadge />
            <SectionTitle id="scope" n={1}>
              {r.scope.title}
            </SectionTitle>
            <div className={s.cols}>
              <div>
                <h4>{l.inScope}</h4>
                <ul>
                  {r.scope.inScope.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4>{l.outOfScope}</h4>
                <ul>
                  {r.scope.outOfScope.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              </div>
            </div>
            <h4>{l.assumptions}</h4>
            <ul>
              {r.scope.assumptions.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </section>

          <section className={s.reportSection} aria-labelledby="flow">
            <FictionalBadge />
            <SectionTitle id="flow" n={2}>
              {r.flow.title}
            </SectionTitle>
            <ol className={`plain-list ${s.flow}`}>
              {r.flow.steps.map((step) => (
                <li key={step.id}>
                  <span className="mono">{step.id}</span>
                  {step.text}
                </li>
              ))}
            </ol>
          </section>

          <section className={s.reportSection} aria-labelledby="findings">
            <FictionalBadge />
            <SectionTitle id="findings" n={3}>
              {r.findings.title}
            </SectionTitle>
            <FindingsTable findings={r.findings.items} />
          </section>

          <section className={s.reportSection} aria-labelledby="evidence">
            <FictionalBadge />
            <SectionTitle id="evidence" n={4}>
              {r.evidence.title}
            </SectionTitle>
            <div className="table-scroll" tabIndex={0} role="region" aria-label={l.evidenceTable}>
              <table className={s.evidence}>
                <thead>
                  <tr>
                    {[col.id, col.kind, col.where, col.captured, col.note, col.sha256].map((th) => (
                      <th key={th} scope="col">
                        {th}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {r.evidence.items.map((e) => (
                    <tr key={e.id} id={e.id.toLowerCase()}>
                      <th scope="row" className="mono">
                        {e.id}
                      </th>
                      <td data-label={col.kind}>{e.kind}</td>
                      <td data-label={col.where}>{e.where}</td>
                      <td data-label={col.captured} className="mono">
                        {e.captured}
                      </td>
                      <td data-label={col.note}>{e.note}</td>
                      <td data-label={col.sha256} className="mono">
                        {e.sha256}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className={s.reportSection} aria-labelledby="actions">
            <FictionalBadge />
            <SectionTitle id="actions" n={5}>
              {r.actions.title}
            </SectionTitle>
            <ol className="plain-list">
              {r.actions.items.map((a) => (
                <li key={a.id} className={s.action}>
                  <div className={s.actionHead}>
                    <span className="mono">{a.id}</span>
                    <span className={`mono ${s.actionPrio}`}>
                      {l.priority}: {r.priority[a.priority]}
                    </span>
                  </div>
                  <h4>{a.title}</h4>
                  <p className="muted">{a.detail}</p>
                  <p className={`mono ${s.actionMeta}`}>
                    {l.addresses} {a.addresses.join(', ')} · {l.owner} {a.owner}
                  </p>
                </li>
              ))}
            </ol>
          </section>

          <section className={s.reportSection} aria-labelledby="call">
            <FictionalBadge />
            <SectionTitle id="call" n={6}>
              {r.call.title}
            </SectionTitle>
            <p>{r.call.text}</p>
          </section>

          <section className={s.reportSection} aria-labelledby="limits">
            <SectionTitle id="limits" n={7}>
              {r.limits.title}
            </SectionTitle>
            <p>{r.limits.text}</p>
          </section>
        </article>

        <div className={s.reportCta}>
          <h2>{r.cta.title}</h2>
          <p className="lede">
            {r.cta.lead} {priceLine}
          </p>
          <div className="btn-row">
            <ButtonLink href={`${to('contact')}?topic=review`}>{r.cta.button}</ButtonLink>
            <ButtonLink href={to('review')} variant="secondary">
              {l.aboutReview}
            </ButtonLink>
          </div>
        </div>
      </div>
    </>
  );
}

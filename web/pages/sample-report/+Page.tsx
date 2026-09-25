import { PageHero } from '@/components/layout/PageHero';
import { FictionalBadge } from '@/components/report/FictionalBadge';
import { FindingsTable } from '@/components/report/FindingsTable';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { StatusPill } from '@/components/ui/StatusPill';
import { sampleReport as r } from '@/i18n/en/sample-report';
import type { Status } from '@/lib/status';
import s from './page.module.css';

const counts = (['missing', 'review', 'done'] as Status[]).map((status) => ({
  status,
  count: r.findings.items.filter((f) => f.status === status).length,
}));
const h = r.header;
const summary: [string, string, boolean][] = [
  ['Report ID', h.reportId, true],
  ['Client', h.client, false],
  ['System', h.system, false],
  ['Channels', h.channels, false],
  ['Markets', h.markets, false],
  ['Reviewed', h.reviewed, false],
  ['Version', h.version, true],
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

function SectionTitle({ id, n, children }: { id: string; n: number; children: string }) {
  return (
    <h3 id={id}>
      <span className="mono">{n}</span> {children}
    </h3>
  );
}

export default function Page() {
  return (
    <>
      <PageHero eyebrow={r.hero.eyebrow} title={r.hero.title} lede={r.hero.lede} />
      <div className={`container ${s.reportWrap}`}>
        <p className={s.banner} role="note">
          <strong>Fictional example.</strong> {r.hero.banner}
        </p>

        <article className={s.report} aria-labelledby="report-title">
          <header className={s.reportHeader}>
            <FictionalBadge />
            <h2 id="report-title">Article 50 Review: {h.system}</h2>
            <dl className={s.reportSummary}>
              {summary.map(([k, v, mono]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd className={mono ? 'mono' : undefined}>{v}</dd>
                </div>
              ))}
            </dl>
            <div className={s.reportCounts} aria-label="Findings by status">
              {counts.map((c) => (
                <span key={c.status} className={s.reportCount}>
                  <StatusPill status={c.status} /> <span className="mono">×{c.count}</span>
                </span>
              ))}
            </div>
          </header>

          <nav className={s.reportToc} aria-label="Report sections">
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
                <h4>In scope</h4>
                <ul>
                  {r.scope.inScope.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4>Out of scope</h4>
                <ul>
                  {r.scope.outOfScope.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              </div>
            </div>
            <h4>Role assumptions (to confirm)</h4>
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
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Evidence notes table">
              <table className={s.evidence}>
                <thead>
                  <tr>
                    {['ID', 'Type', 'Where', 'Captured', 'Note', 'SHA-256'].map((th) => (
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
                      <td data-label="Type">{e.kind}</td>
                      <td data-label="Where">{e.where}</td>
                      <td data-label="Captured" className="mono">
                        {e.captured}
                      </td>
                      <td data-label="Note">{e.note}</td>
                      <td data-label="SHA-256" className="mono">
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
                    <span className={`mono ${s.actionPrio}`}>Priority: {a.priority}</span>
                  </div>
                  <h4>{a.title}</h4>
                  <p className="muted">{a.detail}</p>
                  <p className={`mono ${s.actionMeta}`}>
                    Addresses {a.addresses.join(', ')} · Owner: {a.owner}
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
          <p className="lede">{r.cta.text}</p>
          <div className="btn-row">
            <ButtonLink href="/contact/?topic=review">{r.cta.button}</ButtonLink>
            <ButtonLink href="/article-50-review/" variant="secondary">
              About the review
            </ButtonLink>
          </div>
        </div>
      </div>
    </>
  );
}

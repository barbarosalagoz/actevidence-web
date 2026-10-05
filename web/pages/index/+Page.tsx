import { SampleReportCard } from '@/components/report/SampleReportCard';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Callout } from '@/components/ui/Callout';
import { Card } from '@/components/ui/Card';
import { Section } from '@/components/ui/Section';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { officialSources, site } from '@/config/site';
import { useCopy, useLocale, useRoutes } from '@/i18n';
import { articlePath, articleSlugs } from '@/i18n/routes';
import { formatDate } from '@/lib/dates';
import s from './page.module.css';

// The Commission FAQ behind the timing paragraph, and the article the paragraph links to.
type Faq = Extract<(typeof officialSources)[number], { id: 'faq-art50' }>;
const faq = officialSources.find((source): source is Faq => source.id === 'faq-art50')!;
const inPractice = articleSlugs.find((slugs) => slugs.en === 'article-50-in-practice')!;
// The deliverables are written for the review page, where they are the first place the role terms appear
// and so carry "(provider)"/"(deployer)". On the home page the report card above has already glossed them.
const withoutGlosses = (text: string) => text.replace(/ \((?:provider|deployer)\)/g, '');

export default function Page() {
  const { home: c, review, ui } = useCopy();
  const locale = useLocale();
  const to = useRoutes();
  return (
    <>
      <section className={s.hero} aria-labelledby="hero-title">
        <div className={`container ${s.heroGrid}`}>
          <div>
            <p className="eyebrow">{c.hero.eyebrow}</p>
            <h1 id="hero-title">{c.hero.title}</h1>
            <p className="lede">{c.hero.lede}</p>
            <div className="btn-row">
              <ButtonLink href={`${to('contact')}?topic=review`}>{c.hero.primaryCta}</ButtonLink>
              <ButtonLink href={`${to('contact')}?topic=workshop`} variant="secondary">
                {c.hero.secondaryCta}
              </ButtonLink>
            </div>
            <p className={s.heroNote}>{c.hero.note}</p>
          </div>
          <div>
            <SampleReportCard />
          </div>
        </div>
      </section>

      <Section tone="white" labelledby="audiences-title">
        <SectionHeading id="audiences-title" eyebrow={c.audiences.eyebrow} title={c.audiences.title} />
        <ul className={`grid grid-3 plain-list ${s.audiences}`}>
          {c.audiences.items.map((a) => (
            <li key={a.title}>
              <h3>{a.title}</h3>
              <p className="muted">{a.text}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section labelledby="reviewed-title">
        <div className={s.split}>
          <SectionHeading
            id="reviewed-title"
            eyebrow={c.reviewed.eyebrow}
            title={c.reviewed.title}
            intro={c.reviewed.intro}
          />
          <ul className={`check-list ${s.reviewedList}`}>
            {c.reviewed.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </Section>

      <Section tone="ink" labelledby="steps-title">
        <SectionHeading id="steps-title" eyebrow={c.steps.eyebrow} title={c.steps.title} />
        <ol className="plain-list grid grid-4">
          {c.steps.items.map((step, i) => (
            <li key={step.name} className={s.step}>
              <span className={`mono ${s.stepN}`}>0{i + 1}</span>
              <h3>{step.name}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section labelledby="receive-title">
        <SectionHeading
          id="receive-title"
          eyebrow={c.receive.eyebrow}
          title={c.receive.title}
          intro={c.receive.intro}
        />
        <ul className="grid grid-3 plain-list">
          {review.deliverables.map((d) => (
            <Card as="li" key={d.title}>
              <h3>{d.title}</h3>
              <p className="muted">{withoutGlosses(d.text)}</p>
            </Card>
          ))}
        </ul>
        <p className={s.afterGrid}>
          <a href={to('sampleReport')}>{c.receive.cta} →</a>
          <a href={to('pricing')}>{c.receive.pricingCta} →</a>
        </p>
        <Callout title={c.receive.limitsTitle} tone="limits">
          <p>{c.receive.limits}</p>
        </Callout>
      </Section>

      <Section tone="white" labelledby="applicability-title">
        <SectionHeading
          id="applicability-title"
          eyebrow={c.applicability.eyebrow}
          title={c.applicability.title}
          intro={c.applicability.text}
        />
        <ul className={`grid grid-3 plain-list ${s.factors}`}>
          {c.applicability.factors.map((f, i) => (
            <li key={f.title}>
              <span className={`mono ${s.factorsN}`}>{String.fromCharCode(65 + i)}</span>
              <h3>{f.title}</h3>
              <p className="muted">{f.text}</p>
            </li>
          ))}
        </ul>
        <div className={s.timing}>
          <p>{c.applicability.timing}</p>
          <p className={`mono ${s.timingSource}`}>
            {c.applicability.sourceLabel}{' '}
            <a href={faq.url}>{`${c.applicability.timingSource} ${formatDate(faq.updated, ui.dateLocale)}`}</a>
          </p>
          <p>
            <a href={articlePath(inPractice[locale], locale)}>{c.applicability.link} →</a>
          </p>
        </div>
      </Section>

      <Section labelledby="training-title" tight>
        <div className={s.teaser}>
          <div>
            <p className="eyebrow">{c.training.eyebrow}</p>
            <h2 id="training-title">{c.training.title}</h2>
            <p className="lede">{c.training.text}</p>
          </div>
          <ButtonLink href={to('training')} variant="secondary">
            {c.training.cta}
          </ButtonLink>
        </div>
      </Section>

      <Section tone="ink" labelledby="final-title">
        <div className={s.final}>
          <h2 id="final-title">{c.final.title}</h2>
          <p className="lede">{c.final.text}</p>
          <div className="btn-row">
            <ButtonLink href={`${to('contact')}?topic=review`} onDark>
              {c.final.primaryCta}
            </ButtonLink>
            <ButtonLink href={`${to('contact')}?topic=workshop`} variant="secondary" onDark>
              {c.final.secondaryCta}
            </ButtonLink>
          </div>
          <p className={s.finalMail}>
            {ui.orEmail} <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
          </p>
        </div>
      </Section>
    </>
  );
}

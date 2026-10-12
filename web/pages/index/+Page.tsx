import { SampleReportCard } from '@/components/report/SampleReportCard';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { Section } from '@/components/ui/Section';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { site } from '@/config/site';
import { useCopy, useRoutes } from '@/i18n';
import s from './page.module.css';

export default function Page() {
  const { home: c, training, ui } = useCopy();
  const to = useRoutes();
  const trainingHref = `${to('contact')}?topic=workshop#training-inquiry`;
  return (
    <>
      <section className={s.hero} aria-labelledby="hero-title">
        <div className={`container ${s.heroGrid}`}>
          <div>
            <p className="eyebrow">{c.hero.eyebrow}</p>
            <h1 id="hero-title">{c.hero.title}</h1>
            <p className="lede">{c.hero.lede}</p>
            <div className="btn-row">
              <ButtonLink href={trainingHref}>{c.hero.primaryCta}</ButtonLink>
              <ButtonLink href={to('review')} variant="secondary">
                {c.hero.secondaryCta}
              </ButtonLink>
            </div>
            <p className={s.heroNote}>{c.hero.note}</p>
          </div>
          <aside className={s.learningPath} aria-labelledby="path-title">
            <p className="eyebrow">{c.path.eyebrow}</p>
            <h2 id="path-title">{c.path.title}</h2>
            <ol className="plain-list">
              {c.path.items.map((item, i) => (
                <li key={item.title}>
                  <span className="mono" aria-hidden="true">
                    0{i + 1}
                  </span>
                  <div>
                    <h3>{item.title}</h3>
                    <p className="muted">{item.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      </section>

      <Section tone="white" labelledby="audiences-title">
        <SectionHeading id="audiences-title" eyebrow={c.audiences.eyebrow} title={c.audiences.title} />
        <ul className={`grid grid-4 plain-list ${s.audiences}`}>
          {c.audiences.items.map((a) => (
            <li key={a.title}>
              <h3>{a.title}</h3>
              <p className="muted">{a.text}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section labelledby="programs-title">
        <SectionHeading
          id="programs-title"
          eyebrow={c.programs.eyebrow}
          title={c.programs.title}
          intro={c.programs.intro}
        />
        <ol className={`grid grid-3 plain-list ${s.programs}`}>
          {training.programs.items.map((program, i) => (
            <Card as="li" key={program.title}>
              <p className="eyebrow" aria-hidden="true">
                0{i + 1}
              </p>
              <h3>
                <a href={`${to('training')}#program-${i + 1}`}>{program.title}</a>
              </h3>
              <p className="muted">{program.objectives}</p>
              <p className={s.programStatus}>{program.status}</p>
            </Card>
          ))}
        </ol>
        <p className={s.afterGrid}>
          <a href={to('training')}>{c.programs.cta} →</a>
        </p>
      </Section>

      <Section tone="ink" labelledby="steps-title">
        <SectionHeading id="steps-title" eyebrow={c.steps.eyebrow} title={c.steps.title} />
        <ol className="plain-list grid grid-4">
          {c.steps.items.map((step, i) => (
            <li key={step.name} className={s.step}>
              <span className={`mono ${s.stepN}`} aria-hidden="true">
                0{i + 1}
              </span>
              <h3>{step.name}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section tone="white" labelledby="reviewed-title">
        <div className={s.split}>
          <div>
            <SectionHeading
              id="reviewed-title"
              eyebrow={c.reviewed.eyebrow}
              title={c.reviewed.title}
              intro={c.reviewed.intro}
            />
            <ul className="check-list">
              {c.reviewed.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className={s.afterGrid}>
              <a href={to('review')}>{c.reviewed.cta} →</a>
              <a href={to('pricing')}>{c.reviewed.pricingCta} →</a>
            </p>
            <p className="muted">{ui.reviewDisclaimer}</p>
          </div>
          <SampleReportCard />
        </div>
      </Section>

      <Section labelledby="partnerships-title" tight>
        <div className={s.teaser}>
          <div>
            <p className="eyebrow">{c.partnerships.eyebrow}</p>
            <h2 id="partnerships-title">{c.partnerships.title}</h2>
            <p className="lede">{c.partnerships.text}</p>
          </div>
          <ButtonLink href={to('partnerships')} variant="secondary">
            {c.partnerships.cta}
          </ButtonLink>
        </div>
      </Section>

      <Section tone="ink" labelledby="final-title">
        <div className={s.final}>
          <h2 id="final-title">{c.final.title}</h2>
          <p className="lede">{c.final.text}</p>
          <div className="btn-row">
            <ButtonLink href={trainingHref} onDark>
              {c.final.primaryCta}
            </ButtonLink>
            <ButtonLink href={to('partnerships')} variant="secondary" onDark>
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

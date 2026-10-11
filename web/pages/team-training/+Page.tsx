import { PageHero } from '@/components/layout/PageHero';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Callout } from '@/components/ui/Callout';
import { Section } from '@/components/ui/Section';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { priceOf } from '@/config/pricing';
import { useCopy, useLocale, usePricing, useRoutes } from '@/i18n';
import s from './page.module.css';

export default function Page() {
  const { training: c } = useCopy();
  const to = useRoutes();
  const price = priceOf(useLocale(), 'training');
  const { taxNote } = usePricing();
  const bookHref = `${to('contact')}?topic=workshop#training-inquiry`;
  const labels = c.programs.labels;
  return (
    <>
      <PageHero eyebrow={c.hero.eyebrow} title={c.hero.title} lede={c.hero.lede}>
        <div className="btn-row">
          <ButtonLink href={bookHref}>{c.hero.cta}</ButtonLink>
        </div>
      </PageHero>
      <Section labelledby="audience-title" tight>
        <h2 id="audience-title" className={s.audienceTitle}>
          {c.audiences.title}
        </h2>
        <ul className={`plain-list ${s.chips}`}>
          {c.audiences.items.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </Section>
      <Section tone="white" labelledby="programs-title">
        <SectionHeading id="programs-title" title={c.programs.title} intro={c.programs.intro} />
        <div className={s.programList}>
          {c.programs.items.map((program, i) => (
            <article
              key={program.title}
              id={`program-${i + 1}`}
              className={s.program}
              aria-labelledby={`program-${i + 1}-title`}
            >
              <div className={s.programHeading}>
                <p className="mono" aria-hidden="true">
                  0{i + 1}
                </p>
                <h3 id={`program-${i + 1}-title`}>{program.title}</h3>
                <p className={s.programStatus}>{program.status}</p>
              </div>
              <div>
                <dl className={s.programFacts}>
                  <div>
                    <dt>{labels.audience}</dt>
                    <dd>{program.audience}</dd>
                  </div>
                  <div>
                    <dt>{labels.objectives}</dt>
                    <dd>{program.objectives}</dd>
                  </div>
                  <div>
                    <dt>{labels.format}</dt>
                    <dd>{program.format}</dd>
                  </div>
                </dl>
                <div className={s.twoCol}>
                  <div>
                    <h4>{labels.outcomes}</h4>
                    <ul>
                      {program.outcomes.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4>{labels.deliverables}</h4>
                    <ul>
                      {program.deliverables.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </Section>
      <Section labelledby="approach-title">
        <div className={s.twoCol}>
          <div>
            <h2 id="approach-title">{c.approach.title}</h2>
            <p>{c.approach.text}</p>
            <ul className="check-list">
              {c.approach.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <Callout title={c.limitsTitle} tone="limits" headingLevel={2}>
            <p>{c.limits}</p>
          </Callout>
        </div>
      </Section>
      <Section tone="white" labelledby="workshop-title">
        <p className="eyebrow">{c.workshop.eyebrow}</p>
        <div className={s.twoCol}>
          <div>
            <h2 id="workshop-title">{c.workshop.title}</h2>
            <p>{c.workshop.text}</p>
          </div>
          <div className={s.price}>
            <p className={s.priceLine}>
              <span className={s.priceName}>{price.name}</span>
              <strong className={s.priceAmount}>{price.price}</strong>
            </p>
            <p className="muted">
              {price.note} {taxNote}
            </p>
            <p>
              <a href={to('pricing')}>{c.workshop.pricingLink}</a>
            </p>
          </div>
        </div>
      </Section>
      <Section tone="ink" labelledby="final-title">
        <h2 id="final-title">{c.final.title}</h2>
        <p className="lede">{c.final.text}</p>
        <div className={`btn-row ${s.finalCta}`}>
          <ButtonLink href={bookHref} onDark>
            {c.final.cta}
          </ButtonLink>
        </div>
      </Section>
    </>
  );
}

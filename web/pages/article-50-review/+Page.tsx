import { PageHero } from '@/components/layout/PageHero';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Callout } from '@/components/ui/Callout';
import { Card } from '@/components/ui/Card';
import { IllustrativeLabel } from '@/components/ui/IllustrativeLabel';
import { Section } from '@/components/ui/Section';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { launchOfferEnabled, priceOf } from '@/config/pricing';
import { useCopy, useLocale, usePricing, useRoutes } from '@/i18n';
import s from './page.module.css';

export default function Page() {
  const { review: c, ui } = useCopy();
  const locale = useLocale();
  const to = useRoutes();
  const { taxNote, launchOffer } = usePricing();
  const price = priceOf(locale, 'review');
  const extra = priceOf(locale, 'additionalSystem');
  return (
    <>
      <PageHero eyebrow={c.hero.eyebrow} title={c.hero.title} lede={c.hero.lede}>
        <div className="btn-row">
          <ButtonLink href={`${to('contact')}?topic=review#review-inquiry`}>{c.hero.cta}</ButtonLink>
          <ButtonLink href={to('sampleReport')} variant="secondary">
            {c.hero.sampleCta}
          </ButtonLink>
        </div>
      </PageHero>

      <Section labelledby="price-title">
        <div className={s.priceGrid}>
          <Card padded="lg">
            <p className="eyebrow" id="price-title">
              {c.price.label}
            </p>
            <p className={s.priceAmount}>{price.amount}</p>
            {price.label && <p className={s.priceUnit}>{price.label}</p>}
            {launchOfferEnabled && <p className={s.priceOffer}>{launchOffer}</p>}
            <p className={s.priceExtra}>
              <span>{extra.name}</span>
              <span className={s.priceExtraValue}>{extra.price}</span>
            </p>
            <p className="muted">{c.price.note}</p>
            <p className={s.priceTax}>{taxNote}</p>
            <p className={s.priceLink}>
              <a href={to('pricing')}>{c.price.allPrices} →</a>
            </p>
          </Card>
          <div>
            <div className={s.examplesHead}>
              <h2 id="examples-title">{c.examples.title}</h2>
              <IllustrativeLabel text={c.examples.note} />
            </div>
            <ul className="check-list">
              {c.examples.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      <Section tone="white" labelledby="deliverables-title">
        <SectionHeading id="deliverables-title" title={c.deliverablesTitle} />
        <ol className={`grid grid-3 plain-list ${s.deliverables}`}>
          {c.deliverables.map((d, i) => (
            <li key={d.title}>
              <span className={`mono ${s.deliverablesN}`}>{String(i + 1).padStart(2, '0')}</span>
              <h3>{d.title}</h3>
              <p className="muted">{d.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section labelledby="covers-title">
        <SectionHeading id="covers-title" title={c.covers.title} intro={c.covers.intro} />
        <div className="grid grid-3">
          {c.covers.groups.map((g) => (
            <div key={g.title}>
              <h3>{g.title}</h3>
              <ul className="check-list">
                {g.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className={s.coversMore}>
          <div>
            <h3>{c.covers.notCovered.title}</h3>
            <ul className="muted">
              {c.covers.notCovered.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3>{c.covers.planned.title}</h3>
            <ul className="muted">
              {c.covers.planned.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      <Section tone="white" labelledby="process-title">
        <SectionHeading id="process-title" title={c.process.title} />
        <ol className={`grid grid-4 plain-list ${s.process}`}>
          {c.process.steps.map((step, i) => (
            <li key={step.title}>
              <span className={`mono ${s.processN}`}>{`${c.process.stepLabel} ${i + 1}`}</span>
              <h3>{step.title}</h3>
              <p className="muted">{step.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section tone="white" labelledby="needs-title">
        <div className={s.twoCol}>
          <div>
            <h2 id="needs-title">{c.needs.title}</h2>
            <ul className="check-list">
              {c.needs.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="muted">{c.needs.note}</p>
          </div>
          <div className="stack">
            <Callout title={c.limits.title} tone="limits" headingLevel={2}>
              <p>{`${ui.reviewDisclaimer} ${c.limits.text}`}</p>
            </Callout>
            <Callout title={c.support.title} headingLevel={2}>
              <p>{c.support.text}</p>
            </Callout>
          </div>
        </div>
      </Section>

      <Section tone="ink" labelledby="final-title">
        <h2 id="final-title">{c.final.title}</h2>
        <p className="lede">{c.final.text}</p>
        <div className={`btn-row ${s.finalCta}`}>
          <ButtonLink href={`${to('contact')}?topic=review#review-inquiry`} onDark>
            {c.final.cta}
          </ButtonLink>
        </div>
      </Section>
    </>
  );
}

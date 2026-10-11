import { PageHero } from '@/components/layout/PageHero';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { Section } from '@/components/ui/Section';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { launchOfferEnabled } from '@/config/pricing';
import { useCopy, usePricing, useRoutes } from '@/i18n';
import s from './page.module.css';

// Names, prices, units and notes come from src/config/pricing.ts only. The copy module adds one sentence
// per item, keyed by the price id.
export default function Page() {
  const { pricingPage: c } = useCopy();
  const pricing = usePricing();
  const to = useRoutes();
  return (
    <>
      <PageHero eyebrow={c.hero.eyebrow} title={c.hero.title} lede={c.hero.lede} />

      <Section labelledby="prices-title">
        <SectionHeading id="prices-title" title={c.list.title} />
        <p className={`mono ${s.taxNote}`}>{pricing.taxNote}</p>
        <ul className={`plain-list ${s.list}`}>
          {pricing.items.map((item) => (
            <Card as="li" key={item.id} className={`${s.item}`}>
              <h3 className={s.name}>{item.name}</h3>
              <div className={s.price}>
                <p className={s.amount}>{item.amount}</p>
                {item.label && <p className={s.unit}>{item.label}</p>}
              </div>
              <div className={s.body}>
                <p>{c.descriptions[item.id]}</p>
                {item.note && <p className="muted">{item.note}</p>}
                {launchOfferEnabled && item.id === 'review' && <p className={s.offer}>{pricing.launchOffer}</p>}
                {item.id === 'review' && <p className="muted">{c.reviewScopeLimits}</p>}
              </div>
            </Card>
          ))}
        </ul>
        <div className={s.future}>
          <h3>{c.future.title}</h3>
          <ul className="muted">
            {c.future.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </Section>

      <Section tone="white" labelledby="how-title">
        <SectionHeading id="how-title" title={c.how.title} />
        <ul className={`check-list ${s.how}`}>
          {c.how.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Section>

      <Section tone="ink" labelledby="final-title">
        <h2 id="final-title">{c.final.title}</h2>
        <p className="lede">{c.final.text}</p>
        <div className={`btn-row ${s.finalCta}`}>
          <ButtonLink href={`${to('contact')}?topic=review#review-inquiry`} onDark>
            {c.final.cta}
          </ButtonLink>
          <ButtonLink href={to('review')} variant="secondary" onDark>
            {c.final.reviewLink}
          </ButtonLink>
          <ButtonLink href={to('training')} variant="secondary" onDark>
            {c.final.trainingLink}
          </ButtonLink>
        </div>
      </Section>
    </>
  );
}

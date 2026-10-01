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
  const bookHref = `${to('contact')}?topic=workshop`;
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

      <Section tone="white" labelledby="curriculum-title">
        <SectionHeading id="curriculum-title" title={c.curriculum.title} intro={c.curriculum.intro} />
        <ol className={`plain-list ${s.modules}`}>
          {c.curriculum.modules.map((m, i) => (
            <li key={m.title} className={s.module}>
              <span className={`mono ${s.moduleN}`}>{String(i + 1).padStart(2, '0')}</span>
              <div>
                <h3>{m.title}</h3>
                <p className="muted">{m.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <Section labelledby="format-title">
        <div className={s.twoCol}>
          <div>
            <h2 id="format-title">{c.format.title}</h2>
            <div className={s.price}>
              <p className={s.priceLine}>
                <span className={s.priceName}>{price.name}</span>
                <strong className={s.priceAmount}>{price.price}</strong>
              </p>
              <p className="muted">
                {price.note} {taxNote}
              </p>
              <p>
                <a href={to('pricing')}>{c.format.allPrices}</a>
              </p>
            </div>
            <ul className="check-list">
              {c.format.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="muted">{c.format.literacy}</p>
          </div>
          <Callout title={c.limitsTitle} tone="limits" headingLevel={2}>
            <p>{c.limits}</p>
          </Callout>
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

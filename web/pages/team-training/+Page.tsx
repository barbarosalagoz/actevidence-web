import { PageHero } from '@/components/layout/PageHero';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Callout } from '@/components/ui/Callout';
import { Section } from '@/components/ui/Section';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { training as c } from '@/i18n/en/training';
import s from './page.module.css';

export default function Page() {
  return (
    <>
      <PageHero eyebrow={c.hero.eyebrow} title={c.hero.title} lede={c.hero.lede}>
        <div className="btn-row">
          <ButtonLink href="/contact/?topic=workshop">{c.hero.cta}</ButtonLink>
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
            <ul className="check-list">
              {c.format.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="muted">{c.format.literacy}</p>
          </div>
          <Callout title="Education, not legal advice" tone="limits" headingLevel={2}>
            <p>{c.limits}</p>
          </Callout>
        </div>
      </Section>

      <Section tone="ink" labelledby="final-title">
        <h2 id="final-title">{c.final.title}</h2>
        <p className="lede">{c.final.text}</p>
        <div className={`btn-row ${s.finalCta}`}>
          <ButtonLink href="/contact/?topic=workshop" onDark>
            {c.final.cta}
          </ButtonLink>
        </div>
      </Section>
    </>
  );
}

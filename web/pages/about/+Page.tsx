import { PageHero } from '@/components/layout/PageHero';
import { Placeholder } from '@/components/ui/Placeholder';
import { Section } from '@/components/ui/Section';
import { site } from '@/config/site';
import { about as c } from '@/i18n/en/about';
import s from './page.module.css';

export default function Page() {
  const a = site.legalEntity.address;
  return (
    <>
      <PageHero eyebrow={c.hero.eyebrow} title={c.hero.title} lede={c.hero.lede} />

      <Section labelledby="independence-title">
        <div className={s.twoCol}>
          <div>
            <h2 id="independence-title">{c.independence.title}</h2>
            {c.independence.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
          <div>
            <h2 id="principles-title">{c.principles.title}</h2>
            <dl className={s.principles}>
              {c.principles.items.map((p) => (
                <div key={p.title}>
                  <dt>{p.title}</dt>
                  <dd className="muted">{p.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </Section>

      <Section tone="white" labelledby="founder-title">
        <div className={s.founder}>
          <div className={s.founderPhoto}>
            <Placeholder label={c.founder.photoPlaceholder} block>
              Founder photo to be supplied. Use a real, recent photo with the founder's consent.
            </Placeholder>
          </div>
          <div>
            <p className="eyebrow">{c.founder.eyebrow}</p>
            <h2 id="founder-title">{c.founder.name}</h2>
            <p className={s.founderRole}>{c.founder.role}</p>
            {c.founder.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
            <dl className={s.founderFacts}>
              <div>
                <dt>{c.founder.languagesLabel}</dt>
                <dd>{site.founder.languages.join(', ')}</dd>
              </div>
              <div>
                <dt>Open source</dt>
                <dd>
                  <a href={site.founder.barkeepUrl} rel="noopener">
                    {c.founder.barkeepLabel}
                  </a>
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </Section>

      <Section labelledby="entity-title" tight>
        <h2 id="entity-title" className={s.entityTitle}>
          {c.entity.title}
        </h2>
        <p>
          {site.legalEntity.relationship}
          <br />
          {a.street}, {a.locality}, {a.region}, {a.country}
        </p>
        <p>
          Contact: <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
        </p>
      </Section>
    </>
  );
}

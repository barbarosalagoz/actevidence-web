import { PageHero } from '@/components/layout/PageHero';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { Section } from '@/components/ui/Section';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { useCopy, useRoutes } from '@/i18n';

export default function Page() {
  const { partnerships: c } = useCopy();
  const to = useRoutes();
  const href = `${to('contact')}?topic=workshop#training-inquiry`;
  return (
    <>
      <PageHero eyebrow={c.hero.eyebrow} title={c.hero.title} lede={c.hero.lede}>
        <div className="btn-row">
          <ButtonLink href={href}>{c.hero.cta}</ButtonLink>
        </div>
      </PageHero>
      <Section tone="white" labelledby="models-title">
        <SectionHeading id="models-title" title={c.models.title} intro={c.models.intro} />
        <ul className="grid grid-3 plain-list">
          {c.models.items.map((model) => (
            <Card as="li" key={model.title}>
              <h3>{model.title}</h3>
              <p>{model.text}</p>
              <p className="muted">{model.detail}</p>
            </Card>
          ))}
        </ul>
      </Section>
      <Section labelledby="process-title">
        <SectionHeading id="process-title" title={c.process.title} />
        <ol className="prose">
          {c.process.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      </Section>
      <Section tone="ink" labelledby="final-title">
        <h2 id="final-title">{c.final.title}</h2>
        <p className="lede">{c.final.text}</p>
        <ButtonLink href={href} onDark>
          {c.final.cta}
        </ButtonLink>
      </Section>
    </>
  );
}

import { ReviewForm } from '@/components/form/ReviewForm';
import { PageHero } from '@/components/layout/PageHero';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { contactFormEnabled } from '@/config/features';
import { site } from '@/config/site';
import { type Copy, useCopy, useLocale, useRoutes } from '@/i18n';
import s from './page.module.css';

const mail = <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>;

function EmailUs({ c }: { c: Copy['contact'] }) {
  return (
    <div className="stack">
      {(['training', 'review'] as const).map((key) => {
        const journey = c.journeys[key];
        return (
          <section key={key} id={`${key}-inquiry`} className={s.emailUs} aria-labelledby={`${key}-title`}>
            <p className="eyebrow">0{key === 'training' ? 1 : 2}</p>
            <h2 id={`${key}-title`}>{journey.title}</h2>
            <p>{journey.text}</p>
            <ButtonLink href={`mailto:${site.contactEmail}?subject=${encodeURIComponent(journey.subject)}`}>
              {journey.cta}
            </ButtonLink>
          </section>
        );
      })}
      <p className={s.emailUsAddress}>
        {c.email.text} {mail}
      </p>
      <p>{c.email.sensitive}</p>
    </div>
  );
}

// English only for now: ReviewForm reads the English copy module directly.
function RequestForm({ c }: { c: Copy['contact'] }) {
  return (
    <>
      <noscript>
        <p className={s.noscript}>
          {c.form.noscript} {mail}.
        </p>
      </noscript>
      <ReviewForm />
    </>
  );
}

export default function Page() {
  const { contact: c } = useCopy();
  const to = useRoutes();
  const locale = useLocale();
  // The Turkish page always shows the "Email us" block and ships no JavaScript.
  const showForm = contactFormEnabled && locale === 'en';
  return (
    <>
      <PageHero eyebrow={c.hero.eyebrow} title={c.hero.title} lede={c.hero.lede} />
      <div className={`container ${s.contact}`}>
        <div className="stack">
          <EmailUs c={c} />
          {showForm && <RequestForm c={c} />}
        </div>
        <aside className={s.contactAside} aria-labelledby="next-title">
          <h2 id="next-title">{c.aside.title}</h2>
          <ol>
            {c.aside.items.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ol>
          <p>
            {c.aside.privacy} <a href={to('privacy')}>{c.aside.privacyLink}</a>.
          </p>
          {showForm && (
            <p>
              {c.aside.preferEmail} {mail}
            </p>
          )}
        </aside>
      </div>
    </>
  );
}

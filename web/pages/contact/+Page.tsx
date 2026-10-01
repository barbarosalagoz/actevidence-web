import { ReviewForm } from '@/components/form/ReviewForm';
import { PageHero } from '@/components/layout/PageHero';
import { contactFormEnabled } from '@/config/features';
import { site } from '@/config/site';
import { type Copy, useCopy, useLocale, useRoutes } from '@/i18n';
import s from './page.module.css';

const mail = <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>;

function EmailUs({ c }: { c: Copy['contact'] }) {
  return (
    <section className={s.emailUs} aria-labelledby="email-title">
      <h2 id="email-title">{c.email.title}</h2>
      <p className={s.emailUsAddress}>
        {c.email.text} {mail}
      </p>
      <p>{c.email.include}</p>
      <ul>
        {c.email.items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
      <p>{c.email.sensitive}</p>
    </section>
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
        <div>{showForm ? <RequestForm c={c} /> : <EmailUs c={c} />}</div>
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

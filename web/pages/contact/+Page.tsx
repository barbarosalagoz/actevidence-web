import { ReviewForm } from '@/components/form/ReviewForm';
import { PageHero } from '@/components/layout/PageHero';
import { contactFormEnabled } from '@/config/features';
import { site } from '@/config/site';
import { contact as c } from '@/i18n/en/contact';
import s from './page.module.css';

const mail = <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>;

function EmailUs() {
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

function RequestForm() {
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
  return (
    <>
      <PageHero eyebrow={c.hero.eyebrow} title={c.hero.title} lede={c.hero.lede} />
      <div className={`container ${s.contact}`}>
        <div>{contactFormEnabled ? <RequestForm /> : <EmailUs />}</div>
        <aside className={s.contactAside} aria-labelledby="next-title">
          <h2 id="next-title">{c.aside.title}</h2>
          <ol>
            {c.aside.items.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ol>
          <p>
            {c.aside.privacy} <a href="/privacy/">{c.aside.privacyLink}</a>.
          </p>
          {contactFormEnabled && <p>Prefer email? {mail}</p>}
        </aside>
      </div>
    </>
  );
}

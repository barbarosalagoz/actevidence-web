import { ReviewForm } from '@/components/form/ReviewForm';
import { PageHero } from '@/components/layout/PageHero';
import { site } from '@/config/site';
import { contact as c } from '@/i18n/en/contact';
import s from './page.module.css';

export default function Page() {
  return (
    <>
      <PageHero eyebrow={c.hero.eyebrow} title={c.hero.title} lede={c.hero.lede} />
      <div className={`container ${s.contact}`}>
        <div>
          <noscript>
            <p className={s.noscript}>
              {c.form.noscript} <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.
            </p>
          </noscript>
          <ReviewForm />
        </div>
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
          <p>
            Prefer email? <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
          </p>
        </aside>
      </div>
    </>
  );
}

import { ButtonLink } from '@/components/ui/ButtonLink';
import { site } from '@/config/site';
import { contact as c } from '@/i18n/en/contact';
import s from './page.module.css';

export default function Page() {
  return (
    <section className={`container ${s.thanks}`} aria-labelledby="thanks-title">
      <p className="eyebrow">Request sent</p>
      <h1 id="thanks-title">{c.thanks.title}</h1>
      <p className="lede">
        {c.thanks.text} <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.
      </p>
      <p>{c.thanks.next}</p>
      <div className="btn-row">
        <ButtonLink href="/sample-report/">See the sample report</ButtonLink>
        <ButtonLink href="/" variant="secondary">
          Back to home
        </ButtonLink>
      </div>
    </section>
  );
}

import { ButtonLink } from '@/components/ui/ButtonLink';
import s from './page.module.css';

export default function Page() {
  return (
    <section className={`container ${s.notfound}`} aria-labelledby="nf-title">
      <p className="eyebrow">404</p>
      <h1 id="nf-title">This page does not exist.</h1>
      <p className="lede">It may have moved, or the link may be mistyped.</p>
      <div className="btn-row">
        <ButtonLink href="/">Go to the home page</ButtonLink>
        <ButtonLink href="/contact/" variant="secondary">
          Contact us
        </ButtonLink>
      </div>
    </section>
  );
}

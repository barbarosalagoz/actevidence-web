import { useData } from 'vike-react/useData';
import { SourceList } from '@/components/content/SourceList';
import { PageHero } from '@/components/layout/PageHero';
import { Section } from '@/components/ui/Section';
import { useCopy, useLocale } from '@/i18n';
import { articlePath } from '@/i18n/routes';
import { formatDate } from '@/lib/dates';
import type { Data } from './+data';
import s from './page.module.css';

export default function Page() {
  const articles = useData<Data>();
  const { resources: c, ui } = useCopy();
  const locale = useLocale();
  return (
    <>
      <PageHero eyebrow={c.hero.eyebrow} title={c.hero.title} lede={c.hero.lede} />
      <Section labelledby="articles-title">
        <h2 id="articles-title" className="sr-only">
          {c.index.articlesTitle}
        </h2>
        <ul className={`plain-list ${s.articles}`}>
          {articles.map((a) => (
            <li key={a.slug} className={s.articleCard}>
              <p className={`mono ${s.articleCardMeta}`}>
                {c.index.lastReviewed} {formatDate(a.lastReviewed, ui.dateLocale)}
              </p>
              <h3>
                <a href={articlePath(a.slug, locale)}>{a.title}</a>
              </h3>
              <p className="muted">{a.description}</p>
            </li>
          ))}
        </ul>
      </Section>
      <Section tone="white" labelledby="official-sources" tight>
        <SourceList />
      </Section>
    </>
  );
}

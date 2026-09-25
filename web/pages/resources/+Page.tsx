import { useData } from 'vike-react/useData';
import { SourceList } from '@/components/content/SourceList';
import { PageHero } from '@/components/layout/PageHero';
import { Section } from '@/components/ui/Section';
import { formatDate } from '@/lib/dates';
import type { Data } from './+data';
import s from './page.module.css';

export default function Page() {
  const articles = useData<Data>();
  return (
    <>
      <PageHero
        eyebrow="Resources"
        title="Practical reading on Article 50."
        lede="Plain-language articles on AI Act transparency obligations, each with a visible review date and links to official sources."
      />
      <Section labelledby="articles-title">
        <h2 id="articles-title" className="sr-only">
          Articles
        </h2>
        <ul className={`plain-list ${s.articles}`}>
          {articles.map((a) => (
            <li key={a.slug} className={s.articleCard}>
              <p className={`mono ${s.articleCardMeta}`}>Last reviewed {formatDate(a.lastReviewed)}</p>
              <h3>
                <a href={`/resources/${a.slug}/`}>{a.title}</a>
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

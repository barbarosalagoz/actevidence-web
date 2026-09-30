import { useData } from 'vike-react/useData';
import { usePageContext } from 'vike-react/usePageContext';
import { JsonLd } from '@/components/content/JsonLd';
import { useLocale } from '@/i18n';
import { canonicalPath } from '@/lib/meta';
import { articleSchema } from '@/lib/structured-data';
import type { Data } from './+data';

/** Also the Head of the Turkish article route, which re-exports it: the language comes from the address. */
export default function Head() {
  const d = useData<Data>();
  const { urlPathname } = usePageContext();
  const locale = useLocale();
  return (
    <JsonLd
      data={articleSchema({
        title: d.title,
        description: d.description,
        path: canonicalPath(urlPathname),
        published: new Date(d.published),
        modified: new Date(d.lastReviewed),
        authors: d.authors,
        inLanguage: locale,
      })}
    />
  );
}

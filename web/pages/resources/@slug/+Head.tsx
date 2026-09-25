import { useData } from 'vike-react/useData';
import { usePageContext } from 'vike-react/usePageContext';
import { JsonLd } from '@/components/content/JsonLd';
import { canonicalPath } from '@/lib/meta';
import { articleSchema } from '@/lib/structured-data';
import type { Data } from './+data';

export default function Head() {
  const d = useData<Data>();
  const { urlPathname } = usePageContext();
  return (
    <JsonLd
      data={articleSchema({
        title: d.title,
        description: d.description,
        path: canonicalPath(urlPathname),
        published: new Date(d.published),
        modified: new Date(d.lastReviewed),
        authors: d.authors,
      })}
    />
  );
}

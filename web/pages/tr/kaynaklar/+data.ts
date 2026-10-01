import { type ArticleListData, articleList } from '@/lib/resource-data';

export function data() {
  return articleList('tr');
}
export type Data = ArticleListData;

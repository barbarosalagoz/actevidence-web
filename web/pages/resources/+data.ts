import { type ArticleListData, articleList } from '@/lib/resource-data';

export function data() {
  return articleList('en');
}
export type Data = ArticleListData;

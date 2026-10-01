import { review } from '@/i18n/tr/review';
import { pageTitle } from '@/lib/meta';
import { reviewDescription } from '../../article-50-review/description';

export default {
  title: pageTitle(review.meta.title),
  description: reviewDescription('tr', review.meta.description),
};

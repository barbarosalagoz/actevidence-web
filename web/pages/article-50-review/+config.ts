import { review } from '@/i18n/en/review';
import { pageTitle } from '@/lib/meta';
import { reviewDescription } from './description';

export default {
  title: pageTitle(review.meta.title),
  description: reviewDescription('en', review.meta.description),
};

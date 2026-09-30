import { useCopy } from '@/i18n';
import s from './FictionalBadge.module.css';

/** Repeated on every sample-report section so a screenshot of any part stays clearly labelled. */
export function FictionalBadge() {
  return <span className={s.fictional}>{useCopy().ui.fictional}</span>;
}

import { useCopy } from '@/i18n';
import type { Status } from '@/lib/status';
import s from './StatusPill.module.css';

const tone: Record<Status, string> = { missing: s.pillMissing!, review: s.pillReview!, done: s.pillDone! };

/** Status is always shown with a text label, never colour alone. */
export function StatusPill({ status }: { status: Status }) {
  const label = useCopy().ui.status[status];
  return (
    <span className={`${s.pill} ${tone[status]}`}>
      <span className={s.pillDot} aria-hidden="true" />
      {label}
    </span>
  );
}

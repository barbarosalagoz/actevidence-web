import { type Status, statusLabel } from '@/lib/status';
import s from './StatusPill.module.css';

const tone: Record<Status, string> = { missing: s.pillMissing!, review: s.pillReview!, done: s.pillDone! };

export function StatusPill({ status }: { status: Status }) {
  return (
    <span className={`${s.pill} ${tone[status]}`}>
      <span className={s.pillDot} aria-hidden="true" />
      {statusLabel[status]}
    </span>
  );
}

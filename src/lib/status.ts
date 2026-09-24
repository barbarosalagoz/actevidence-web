export type Status = 'missing' | 'review' | 'done';

/** Status is always shown with a text label, never colour alone. */
export const statusLabel: Record<Status, string> = {
  missing: 'Missing',
  review: 'Needs review',
  done: 'Done',
};

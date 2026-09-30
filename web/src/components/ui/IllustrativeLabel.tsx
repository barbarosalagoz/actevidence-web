import { useCopy } from '@/i18n';
import s from './IllustrativeLabel.module.css';

export function IllustrativeLabel({ text }: { text?: string }) {
  const fallback = useCopy().ui.illustrative;
  return <span className={s.illustrative}>{text ?? fallback}</span>;
}

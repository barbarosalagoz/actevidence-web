import s from './IllustrativeLabel.module.css';

export function IllustrativeLabel({ text = 'Illustrative example' }: { text?: string }) {
  return <span className={s.illustrative}>{text}</span>;
}

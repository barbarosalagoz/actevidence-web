import s from './SectionHeading.module.css';

export function SectionHeading(props: { id: string; eyebrow?: string; title: string; intro?: string; level?: 2 | 3 }) {
  const { id, eyebrow, title, intro, level = 2 } = props;
  const H = level === 2 ? 'h2' : 'h3';
  return (
    <header className={s.sectionHeading}>
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <H id={id}>{title}</H>
      {intro && <p className="lede">{intro}</p>}
    </header>
  );
}

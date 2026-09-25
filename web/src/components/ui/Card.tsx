import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';
import s from './Card.module.css';

export function Card(props: {
  as?: 'div' | 'article' | 'li';
  className?: string;
  padded?: 'md' | 'lg';
  children: ReactNode;
}) {
  const { as: Tag = 'div', className, padded = 'md', children } = props;
  return <Tag className={cx(s.card, padded === 'lg' ? s.cardLg : s.cardMd, className)}>{children}</Tag>;
}

import type { ReactNode } from 'react';
import s from './Placeholder.module.css';

/**
 * Marks content that must be completed before launch. `data-placeholder` is detected by
 * scripts/placeholder-scan.mjs; production builds fail if one remains outside the legal draft pages.
 */
export function Placeholder({
  label,
  block = false,
  children,
}: {
  label: string;
  block?: boolean;
  children?: ReactNode;
}) {
  const Tag = block ? 'div' : 'span';
  return (
    <Tag className={block ? `${s.placeholder} ${s.placeholderBlock}` : s.placeholder} data-placeholder={label}>
      <span className={s.placeholderTag}>Placeholder</span>
      <span>{children ?? label}</span>
    </Tag>
  );
}

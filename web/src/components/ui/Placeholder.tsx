import type { ReactNode } from 'react';
import s from './Placeholder.module.css';

/** Who must resolve a marker: the site owner (facts, accounts, business decisions) or legal counsel. */
export type PlaceholderOwner = 'owner' | 'counsel';

const OWNER_LABEL: Record<PlaceholderOwner, string> = { owner: 'owner', counsel: 'counsel' };

/**
 * Marks content that must be completed before launch, shown as "[TO COMPLETE]". `data-placeholder` is
 * detected by scripts/placeholder-scan.mjs; production builds fail while any marker remains, on every
 * page including the legal drafts.
 */
export function Placeholder({
  label,
  owner,
  block = false,
  children,
}: {
  label: string;
  owner: PlaceholderOwner;
  block?: boolean;
  children?: ReactNode;
}) {
  const Tag = block ? 'div' : 'span';
  return (
    <Tag
      className={block ? `${s.placeholder} ${s.placeholderBlock}` : s.placeholder}
      data-placeholder={label}
      data-placeholder-owner={owner}
    >
      <span className={s.placeholderTag}>[TO COMPLETE · {OWNER_LABEL[owner]}]</span>
      <span>{children ?? label}</span>
    </Tag>
  );
}

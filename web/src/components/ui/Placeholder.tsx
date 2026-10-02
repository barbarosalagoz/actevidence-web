import type { ReactNode } from 'react';
import s from './Placeholder.module.css';

/** Who must resolve a marker: the site owner (facts, accounts, business decisions) or legal counsel. */
export type PlaceholderOwner = 'owner' | 'counsel';

/**
 * Marks content that must be completed before launch, shown as "[TO COMPLETE · owner]" or
 * "[TO COMPLETE · counsel]". `data-placeholder` and `data-placeholder-owner` are detected by
 * scripts/placeholder-scan.mjs; production builds fail while a marker remains outside the legal drafts
 * still under review (LEGAL_DRAFTS in scripts/postbuild.mjs).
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
      <span className={s.placeholderTag}>[TO COMPLETE · {owner}]</span>
      <span>{children ?? label}</span>
    </Tag>
  );
}

import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { cx } from '@/lib/cx';

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  variant?: 'primary' | 'secondary';
  onDark?: boolean;
  children: ReactNode;
};

export function ButtonLink({ href, variant = 'primary', onDark = false, className, children, ...rest }: Props) {
  return (
    <a href={href} className={cx('btn', `btn--${variant}`, onDark && 'btn--on-dark', className)} {...rest}>
      {children}
    </a>
  );
}

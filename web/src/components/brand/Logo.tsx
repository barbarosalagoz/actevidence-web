import s from './Logo.module.css';

/** Official mark (served byte-identical from /brand/) plus the wordmark in IBM Plex Sans 600. */
export const MARK_SRC = { light: '/brand/actevidence-mark.svg', dark: '/brand/actevidence-mark-on-dark.svg' } as const;

export function Logo({ theme = 'light', size = 34 }: { theme?: 'light' | 'dark'; size?: number }) {
  return (
    <span className={`${s.logo} ${theme === 'light' ? s.logoLight : s.logoDark}`}>
      <img src={MARK_SRC[theme]} width={size} height={size} alt="" data-official-mark={theme} />
      <span className={s.logoWord}>
        <span className={s.logoAct}>Act</span>
        <span className={s.logoEvidence}>Evidence</span>
      </span>
    </span>
  );
}

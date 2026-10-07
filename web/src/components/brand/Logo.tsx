import s from './Logo.module.css';

/** Official marks (served byte-identical from /brand/): the dark tile for light grounds, the light tile for dark. */
export const MARK_SRC = { light: '/brand/actevidence-mark.svg', dark: '/brand/actevidence-mark-on-dark.svg' } as const;

/**
 * Mark plus the wordmark in IBM Plex Sans 600. `theme` names the ground the logo sits on.
 * The site uses dark grounds by default, so the header and footer always show the official on-dark mark.
 */
export function Logo({ theme = 'dark', size = 34 }: { theme?: 'light' | 'dark'; size?: number }) {
  const img = <img src={MARK_SRC[theme]} width={size} height={size} alt="" data-official-mark={theme} />;
  return (
    <span className={`${s.logo} ${theme === 'light' ? s.logoLight : s.logoDark}`}>
      {img}
      <span className={s.logoWord}>
        <span className={s.logoAct}>Act</span>
        <span className={s.logoEvidence}>Evidence</span>
      </span>
    </span>
  );
}

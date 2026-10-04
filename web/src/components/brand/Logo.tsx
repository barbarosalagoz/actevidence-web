import s from './Logo.module.css';

/** Official marks (served byte-identical from /brand/): the dark tile for light grounds, the light tile for dark. */
export const MARK_SRC = { light: '/brand/actevidence-mark.svg', dark: '/brand/actevidence-mark-on-dark.svg' } as const;

/**
 * Mark plus the wordmark in IBM Plex Sans 600. `theme` names the ground the logo sits on in the light colour
 * scheme: "light" follows the system colour scheme (the header: paper by day, ink in the dark scheme, so the
 * mark switches through <picture>, with no JavaScript); "dark" is a surface that stays dark in both schemes
 * (the footer), so its mark never changes.
 */
export function Logo({ theme = 'light', size = 34 }: { theme?: 'light' | 'dark'; size?: number }) {
  const img = <img src={MARK_SRC[theme]} width={size} height={size} alt="" data-official-mark={theme} />;
  return (
    <span className={`${s.logo} ${theme === 'light' ? s.logoLight : s.logoDark}`}>
      {theme === 'light' ? (
        <picture>
          <source media="(prefers-color-scheme: dark)" srcSet={MARK_SRC.dark} />
          {img}
        </picture>
      ) : (
        img
      )}
      <span className={s.logoWord}>
        <span className={s.logoAct}>Act</span>
        <span className={s.logoEvidence}>Evidence</span>
      </span>
    </span>
  );
}

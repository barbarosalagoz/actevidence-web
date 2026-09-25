import { legalEntityLine } from '@/config/site';

/**
 * The controller's legal name and registered address in one plain line. `data-legal-entity` marks the only
 * text the English-only check (scripts/english-only.mjs) allows to contain Turkish characters. Use it in
 * the footer, the privacy notice and the legal notice only, never in marketing copy.
 */
export function LegalEntityLine({ className }: { className?: string }) {
  return (
    <span className={className} data-legal-entity="">
      {legalEntityLine()}
    </span>
  );
}

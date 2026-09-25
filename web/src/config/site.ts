// Single source for brand, legal and business facts. Anything not confirmed stays a Placeholder in the UI.

export const site = {
  name: 'ActEvidence',
  tagline: 'Make AI transparency visible.',
  url: 'https://actevidence.tech',
  domain: 'actevidence.tech',
  contactEmail: 'hello@actevidence.tech',
  locale: 'en',
  legalEntity: {
    // Shown only where the law requires it (footer, privacy notice, legal notice), through
    // <LegalEntityLine>. The English-only check allows this text nowhere else.
    name: 'Blockforge Akademi Eğitim Ltd. Şti.',
    address: {
      street: 'Kızılırmak Mah. 1443 Cad. No: 25B İç Kapı No: 8',
      locality: 'Çankaya',
      region: 'Ankara',
      country: 'Türkiye',
    },
  },
  founder: {
    name: 'Barbaros Emre Alagöz',
    role: 'Forward Deployed AI Engineer',
    languages: ['English', 'French'],
    barkeepUrl: 'https://github.com/barbarosalagoz/barkeep-arc',
  },
  review: {
    startingPriceEur: 490,
  },
} as const;

/** The controller's legal name and registered address, in one plain line. */
export function legalEntityLine(): string {
  const { name, address: a } = site.legalEntity;
  return `${name}, ${a.street}, ${a.locality}, ${a.region}, ${a.country}`;
}

export const officialSources = [
  {
    id: 'service-desk-art50',
    title: 'Article 50: Transparency obligations for providers and deployers of certain AI systems',
    publisher: 'AI Act Service Desk, European Commission',
    url: 'https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-50',
    accessed: '2026-09-24',
  },
  {
    id: 'faq-art50',
    title: 'Transparency obligations under Article 50 of the AI Act (FAQ)',
    publisher: 'European Commission, Shaping Europe’s digital future',
    url: 'https://digital-strategy.ec.europa.eu/en/faqs/transparency-obligations-under-article-50-ai-act',
    updated: '2026-07-24',
    accessed: '2026-09-24',
  },
  {
    id: 'guidelines-art50',
    title: 'Guidelines on transparency obligations for providers and deployers of certain AI systems',
    publisher: 'European Commission, Shaping Europe’s digital future',
    url: 'https://digital-strategy.ec.europa.eu/en/policies/guidelines-ai-transparency-obligations',
    updated: '2026-08-06',
    accessed: '2026-09-24',
  },
] as const;

export type OfficialSourceId = (typeof officialSources)[number]['id'];

export const nav = [
  { href: '/article-50-review/', label: 'Article 50 Review' },
  { href: '/team-training/', label: 'Team Training' },
  { href: '/sample-report/', label: 'Sample Report' },
  { href: '/resources/', label: 'Resources' },
  { href: '/about/', label: 'About' },
] as const;

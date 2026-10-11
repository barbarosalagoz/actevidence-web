// Single source for brand, legal and business facts. Anything not confirmed stays a [TO COMPLETE] marker (Placeholder) in the UI.
// Prices are in ./pricing.ts; page addresses and the navigation are in src/i18n/routes.ts.

export const site = {
  name: 'ActEvidence',
  tagline: 'Practical AI Training, Responsible Adoption & Evidence-Based Learning.',
  url: 'https://actevidence.tech',
  domain: 'actevidence.tech',
  contactEmail: 'barbaros@actevidence.tech',
  locale: 'en',
  legalEntity: {
    name: 'Blockforge Akademi Eğitim Ltd. Şti.',
    relationship: 'ActEvidence is a brand of Blockforge Akademi Eğitim Ltd. Şti.',
    mersis: '0178182625900001',
    address: {
      street: 'Kızılırmak Mah. 1443 Cad. No: 25B İç Kapı No: 8',
      locality: 'Çankaya',
      region: 'Ankara',
      country: 'Türkiye',
      countryCode: 'TR',
    },
  },
  founder: {
    name: 'Barbaros Emre Alagöz',
    role: 'Educator & AI/technology practitioner',
    barkeepUrl: 'https://github.com/barbarosalagoz/barkeep-arc',
  },
} as const;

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

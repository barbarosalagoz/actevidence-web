// Words shared by every page: header, footer, labels and the two approved disclaimers.
export const ui = {
  /** BCP 47 tag for dates and og:locale. */
  dateLocale: 'en-GB',
  ogLocale: 'en_GB',
  ogImageAlt: 'ActEvidence: Build AI capability your teams can actually use.',
  tagline: 'Practical AI Training, Responsible Adoption & Evidence-Based Learning.',
  skipLink: 'Skip to content',
  homeLabel: 'ActEvidence home',
  nav: {
    main: 'Main',
    mobile: 'Main (mobile)',
    footer: 'Footer',
    menu: 'Menu',
    review: 'AI Transparency Review',
    pricing: 'Pricing',
    training: 'Corporate Training',
    partnerships: 'Partnerships',
    sampleReport: 'Sample Report',
    resources: 'Resources',
    about: 'About',
    contact: 'Contact',
    cta: 'Get in touch',
  },
  /** The link to the same page in the other language. Written in that language, as a plain link. */
  languageSwitch: { label: 'Türkçe', lang: 'tr' },
  footer: {
    intro:
      'Practical AI training and responsible adoption in English and Turkish. Article 50 technical readiness reviews are a separate, scoped service.',
    // Approved wording. scripts/content-rules.mjs requires this exact sentence on every English page.
    disclaimer: 'Not a legal opinion, a formal audit or a compliance certificate.',
    services: 'Services',
    legal: 'Legal',
    contact: 'Contact',
    privacy: 'Privacy notice',
    cookies: 'Cookies',
    imprint: 'Imprint',
    brandOf: 'ActEvidence is a brand of Blockforge Akademi Eğitim Ltd. Şti.',
    notAffiliated: 'ActEvidence is not affiliated with the European Commission.',
  },
  // Approved wording. scripts/content-rules.mjs requires this exact sentence on the review page.
  reviewDisclaimer: 'This is a technical readiness review, not legal advice.',
  legal: {
    eyebrow: 'Legal',
    draftEyebrow: 'Legal · Draft',
    updated: 'Last updated',
    draftUpdated: 'Draft last edited',
  },
  status: { missing: 'Missing', review: 'Needs review', done: 'Done' },
  illustrative: 'Illustrative example',
  fictional: 'Fictional example',
  sources: {
    title: 'Official sources',
    updated: 'page updated',
    accessed: 'accessed',
  },
  orEmail: 'Or email',
  contactLabel: 'Contact:',
} as const;

export const about = {
  meta: {
    title: 'About',
    description:
      'ActEvidence is an independent education and review service focused on EU AI Act Article 50 transparency for customer-facing AI.',
  },
  hero: {
    eyebrow: 'About',
    title: 'An independent education and review service.',
    lede: 'ActEvidence exists to make AI transparency visible: to the people who meet AI systems, and to the teams responsible for them.',
  },
  independence: {
    title: 'What we are, and what we are not',
    paragraphs: [
      'ActEvidence teaches teams about EU AI Act transparency obligations and reviews customer-facing AI systems against the relevant Article 50 questions. We document what we observe and recommend practical next steps.',
      'We are not a law firm, a certification body or a notified body, and we are not affiliated with the European Commission. We do not issue compliance certificates or legal opinions. Legal conclusions stay with your legal counsel.',
    ],
  },
  principles: {
    title: 'How we work',
    items: [
      { title: 'Plain language', text: 'Clear explanations of what the text says, with links to official sources.' },
      { title: 'Evidence over assertion', text: 'Every observation points to something that can be checked.' },
      { title: 'Scoped and specific', text: 'One system or flow at a time, with assumptions written down.' },
      { title: 'Honest about limits', text: 'We say what a review covers and what it does not.' },
    ],
  },
  founder: {
    eyebrow: 'Founder',
    name: 'Barbaros Emre Alagöz',
    role: 'Forward Deployed AI Engineer',
    paragraphs: [
      'Barbaros brings 16 years of teaching experience to ActEvidence: as an English language teacher from 2006 to 2023, and as an academic coordinator. Barbaros holds the Cambridge Train the Trainer qualification and a Level 7 TESOL Diploma.',
      'Barbaros trained Rise In’s first Stellar developer cohort and an Internet Computer developer cohort, and built Barkeep Arc, an open-source on-chain spending cap for AI agents on Arc mainnet.',
    ],
    languagesLabel: 'Languages',
    languages: 'English, Turkish, French',
    openSourceLabel: 'Open source',
    barkeepLabel: 'Barkeep Arc on GitHub',
  },
  entity: {
    title: 'Legal entity',
  },
} as const;

export const home = {
  meta: {
    title: 'ActEvidence · Article 50 training and transparency reviews',
    description:
      'Practical EU AI Act Article 50 training, and a review of the chat assistant on one public page of your website with human review before release. Educational and technical readiness service, not legal advice.',
  },
  hero: {
    eyebrow: 'EU AI Act · Article 50 transparency',
    title: 'Practical Article 50 training and transparency reviews for customer-facing AI.',
    lede: 'ActEvidence helps teams understand which Article 50 transparency questions are relevant to their AI system, records what the chat assistant on one public page shows to visitors, and keeps hash-locked evidence of what was reviewed.',
    primaryCta: 'Request an Article 50 review',
    secondaryCta: 'Book a team workshop',
    note: 'Educational and technical readiness service. Not legal advice.',
  },
  // The report preview in the hero. One text per finding, in the order of the rows in SampleReportCard.
  reportCard: {
    title: 'Chat assistant on the homepage',
    meta: 'Example Retail (fictional) · one public page · desktop',
    // Label and value, in the order of the real report's finding fields.
    rows: [
      ['AI assistant likely', 'Yes'],
      ['AI disclosure in the first message', 'Absent'],
      ['Obvious to the visitor', 'No'],
      ['Chat widget', 'Intercom'],
    ],
    caption: 'Illustrative example with fictional data.',
    captionLink: 'See the full sample report',
  },
  audiences: {
    eyebrow: 'Who it helps',
    title: 'For the teams who put AI in front of customers.',
    items: [
      {
        title: 'Product and UX',
        text: 'See where and when users meet the AI system, and whether that moment is clear to them.',
      },
      {
        title: 'Engineering',
        text: 'Understand what a first-message disclosure means in the build, and which questions sit with the chat vendor.',
      },
      {
        title: 'Customer support',
        text: 'Know what to say when customers ask whether they are talking to a person or an AI system.',
      },
      {
        title: 'Marketing and content',
        text: 'Separate the narrow cases Article 50 covers from everyday AI-assisted content that it does not.',
      },
      {
        title: 'Compliance and legal',
        text: 'Get a structured, evidence-based starting point to discuss with your legal counsel.',
      },
    ],
  },
  reviewed: {
    eyebrow: 'What is reviewed',
    title: 'The chat assistant on one public page, as a visitor sees it.',
    intro: 'The review looks at what the page shows rather than at a policy document:',
    items: [
      'One public page of your website, loaded once in an isolated desktop browser',
      'The chat widget, opened by its own launcher, from a vendor our tool recognises',
      'Its first message, header and launcher wording, in English, Dutch, French, Swedish, German or Turkish',
      'A masked screenshot and the texts as evidence, reviewed by a member of our team before release',
    ],
  },
  steps: {
    eyebrow: 'How it works',
    title: 'Scan → Verify → Fix → Prove',
    items: [
      {
        name: 'Scan',
        text: 'Our tool loads the page and opens the chat widget in an isolated desktop browser.',
      },
      {
        name: 'Verify',
        text: 'A member of our team reads the evidence and approves or rejects the observation.',
      },
      {
        name: 'Fix',
        text: 'You decide what to change in the first message. We can re-check the page afterwards.',
      },
      {
        name: 'Prove',
        text: 'Keep the hash-locked findings and evidence report, in English and Turkish.',
      },
    ],
  },
  receive: {
    eyebrow: 'What you receive',
    title: 'A report your team can act on.',
    intro:
      'Every review ends with a written report: the observation, the evidence with hashes, released after human approval.',
    cta: 'See the sample report',
    pricingCta: 'See pricing',
    limitsTitle: 'What the review does not provide',
    limits:
      'The review does not provide AI Act risk classification, data-governance audits, legal opinions or a compliance certificate. Legal conclusions require qualified legal counsel; broader assessments require appropriately qualified specialists.',
  },
  applicability: {
    eyebrow: 'Applicability',
    title: 'Article 50 does not apply to every AI use in the same way.',
    text: 'Whether an obligation is relevant depends on three things. The review does not decide them: write them down and check them with your legal counsel.',
    factors: [
      {
        title: 'The system',
        text: 'What it does: interacting directly with people, generating synthetic content, recognising emotions, categorising people using biometric data, or producing deepfakes or public-interest text.',
      },
      {
        title: 'The role',
        text: 'Article 50 places some obligations on providers of AI systems and others on deployers. The same company can be one, the other, or both.',
      },
      {
        title: 'The use case',
        text: 'Context matters. There are exceptions, for example where it is obvious that someone is interacting with an AI system, or where AI-generated text has undergone human review or editorial control.',
      },
    ],
    timing:
      'Article 50 has applied since 2 August 2026. According to the European Commission, a limited grace period applies only to the machine-readable marking obligation in Article 50(2), for AI systems placed on the market before 2 August 2026: providers of those systems must comply from 2 December 2026.',
    sourceLabel: 'Source:',
    // Followed by the date the FAQ page was last updated (officialSources in src/config/site.ts).
    timingSource: 'European Commission FAQ, page updated',
    link: 'Read: Article 50 in practice',
  },
  training: {
    eyebrow: 'Team training',
    title: 'Build shared understanding before you build the fix.',
    text: 'An applied workshop for product, engineering, UX, support, marketing and compliance teams, in English or Turkish.',
    cta: 'Explore the workshop',
  },
  final: {
    title: 'Start with one page.',
    text: 'Tell us the page with the chat assistant. We start with a scope check to confirm the page, the widget and the price.',
    primaryCta: 'Request an Article 50 review',
    secondaryCta: 'Book a team workshop',
  },
} as const;

export const home = {
  meta: {
    title: 'ActEvidence · Article 50 training and transparency reviews',
    description:
      'Practical EU AI Act Article 50 training and human-reviewed transparency reviews for customer-facing AI systems. Educational and technical readiness service, not legal advice.',
  },
  hero: {
    eyebrow: 'EU AI Act · Article 50 transparency',
    title: 'Practical Article 50 training and transparency reviews for customer-facing AI.',
    lede: 'ActEvidence helps teams understand which Article 50 transparency questions are relevant to their AI system, check what users actually see, and keep clear evidence of what was reviewed and what changed.',
    primaryCta: 'Request an Article 50 review',
    secondaryCta: 'Book a team workshop',
    note: 'Educational and technical readiness service. Not legal advice.',
  },
  // The report preview in the hero. One text per finding, in the order of the rows in SampleReportCard.
  reportCard: {
    title: 'Help-centre chat assistant',
    meta: 'Example Retail (fictional) · Web + iOS · Deployer, possibly provider',
    rows: [
      'AI disclosed in the first message',
      'Disclosure clear and distinguishable',
      'Consistent on web and in the app',
      'Emotion recognition: not used',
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
        text: 'Understand what marking or disclosure means in the build, and which questions sit with a model vendor.',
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
    title: 'One customer-facing AI system or flow, as users experience it.',
    intro:
      'A review looks at the real user journey rather than a policy document. Typical examples, depending on your product:',
    items: [
      'A chat or voice assistant on your website, app or support line',
      'A feature that generates images, audio, video or text for users',
      'Emotion recognition or biometric categorisation features, if you use them',
      'Deepfake content, or AI-generated text published to inform the public on matters of public interest',
    ],
  },
  steps: {
    eyebrow: 'How it works',
    title: 'Scan → Verify → Fix → Prove',
    items: [
      {
        name: 'Scan',
        text: 'Map the system and its context: who provides it, who deploys it, and where users encounter it.',
      },
      {
        name: 'Verify',
        text: 'Walk the user-facing flow and record evidence against the Article 50 questions that are relevant to it.',
      },
      {
        name: 'Fix',
        text: 'Agree prioritised, practical actions: wording, placement, timing, marking and ownership.',
      },
      {
        name: 'Prove',
        text: 'Keep a findings and evidence report you can share internally and revisit when the product changes.',
      },
    ],
  },
  receive: {
    eyebrow: 'What you receive',
    title: 'A report your team can act on.',
    intro: 'Every review ends with a written report and a call to walk through it.',
    cta: 'See the sample report',
    pricingCta: 'See pricing',
    limitsTitle: 'What the review does not provide',
    limits:
      'The review does not provide AI Act risk classification, data-governance audits, legal opinions or a compliance certificate. Legal conclusions require qualified legal counsel; broader assessments require appropriately qualified specialists.',
  },
  applicability: {
    eyebrow: 'Applicability',
    title: 'Article 50 does not apply to every AI use in the same way.',
    text: 'Whether an obligation is relevant depends on three things. A review starts by writing these down as explicit assumptions, so they can be checked with your legal counsel.',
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
    title: 'Start with one system.',
    text: 'Tell us which AI system or flow you want reviewed. We start with a scope check to confirm the system, the flow and the price.',
    primaryCta: 'Request an Article 50 review',
    secondaryCta: 'Book a team workshop',
  },
} as const;

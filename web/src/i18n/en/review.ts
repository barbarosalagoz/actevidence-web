export const review = {
  meta: {
    title: 'Article 50 Review',
    // {Price} and {unit} are filled from src/config/pricing.ts (pages/article-50-review/description.ts).
    description:
      'A scoped, human-reviewed Article 50 transparency review of one customer-facing AI system or flow. {Price} {unit}, excl. VAT. Not legal advice.',
  },
  hero: {
    eyebrow: 'Article 50 Review',
    title: 'A scoped review of one customer-facing AI system.',
    lede: 'A person, not a tool, reviews what your users actually see. You get the relevant Article 50 questions, the evidence behind each observation, and a prioritised list of what to do next.',
    cta: 'Request a scope check',
    sampleCta: 'See the sample report',
  },
  // The amounts are in src/config/pricing.ts; only the words around them live here.
  price: {
    label: 'Price',
    note: 'Subject to scope confirmation. The scope check confirms the system, the flow, the channels and the final price.',
    allPrices: 'All prices',
  },
  examples: {
    title: 'What a single system or flow can look like',
    note: 'Illustrative examples',
    items: [
      'The chat assistant on your help centre, on web and in the mobile app',
      'A voice agent answering your support line',
      'An in-product feature that generates images for users',
      'A newsletter on matters of public interest drafted with AI',
    ],
  },
  deliverablesTitle: 'What you receive',
  // Also shown on the home page.
  deliverables: [
    {
      title: 'Scope and role assumptions',
      text: 'The system, the flow, the markets and whether you act as provider, deployer or both, written down as assumptions to confirm.',
    },
    {
      title: 'Reviewed user-facing flow',
      text: 'The journey a user takes, step by step, as it was reviewed on the stated dates and channels.',
    },
    {
      title: 'Evidence notes',
      text: 'What was observed at each step, with references to the screenshots, messages or metadata that support it.',
    },
    {
      title: 'Relevant Article 50 questions',
      text: 'The transparency questions that apply to this system and role, and the ones considered and set aside, with the reason.',
    },
    {
      title: 'Prioritised actions',
      text: 'Practical next steps, ordered by priority, each linked to the finding it addresses and a suggested owner.',
    },
    {
      title: 'Review call',
      text: 'A call to walk through the findings with your team and answer questions about the report.',
    },
  ],
  process: {
    title: 'How the review runs',
    // Followed by the step number: "Step 1".
    stepLabel: 'Step',
    steps: [
      {
        title: 'Scope check',
        text: 'You describe the system and where users encounter it. We confirm the scope, the role assumptions and the price in writing.',
      },
      {
        title: 'Review',
        text: 'We walk the agreed flow as a user would, on the agreed channels, and record evidence at each step.',
      },
      {
        title: 'Report',
        text: 'You receive the findings and evidence report, structured like the sample report.',
      },
      {
        title: 'Review call',
        text: 'We walk through the findings together. Timing for each step is agreed during the scope check.',
      },
    ],
  },
  needs: {
    title: 'What we need from you',
    items: [
      'Access to the user-facing flow as a user would see it, for example a public URL or a staging environment',
      'A short description of the system, the vendor or model it relies on, and the markets it serves',
      'A contact who can answer product questions during the review',
    ],
    note: 'We do not need source code, production credentials or personal data. If the flow sits behind a login, we agree a safe way to access it during the scope check. Please do not send credentials through the contact form.',
  },
  limits: {
    title: 'What this review is and is not',
    // Shown after the approved sentence ui.reviewDisclaimer, so it does not repeat it.
    text: 'It is not a formal audit or a compliance certificate, and it does not determine whether your organisation complies with the AI Act. For legal conclusions, consult qualified legal counsel.',
  },
  support: {
    title: 'Optional implementation support',
    text: 'If it helps, we can support your team while you implement the actions, for example by reviewing revised disclosure wording or re-checking the flow after release. This is scoped and priced separately.',
  },
  final: {
    title: 'Start with a scope check.',
    text: 'Tell us about the system you want reviewed. We reply with the proposed scope, the role assumptions and the price.',
    cta: 'Request a scope check',
  },
} as const;

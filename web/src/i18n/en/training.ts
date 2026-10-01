export const training = {
  meta: {
    title: 'Team Training',
    description:
      'An applied EU AI Act Article 50 workshop for product, engineering, UX, customer support, marketing and compliance teams. Delivered in English or Turkish.',
  },
  hero: {
    eyebrow: 'Team Training',
    title: 'An applied Article 50 workshop for the teams who ship customer-facing AI.',
    lede: 'Practical, scenario-based training on EU AI Act transparency obligations: who is responsible for what, what users need to be told, and how to turn that into work your team can plan.',
    cta: 'Book a team workshop',
  },
  audiences: {
    title: 'Who it is for',
    items: ['Product', 'Engineering', 'UX and design', 'Customer support', 'Marketing and content', 'Compliance'],
  },
  curriculum: {
    title: 'Curriculum',
    intro: 'The workshop follows the structure of Article 50 and ends with a plan your team can use.',
    modules: [
      {
        title: 'Provider and deployer roles',
        text: 'How to identify who is the provider and who is the deployer for your system, and why that changes which obligations are relevant.',
      },
      {
        title: 'AI interaction disclosure',
        text: 'When people must be informed that they are interacting with an AI system, and what “clear and distinguishable, at the latest at the first interaction” looks like in real interfaces.',
      },
      {
        title: 'Synthetic-content marking',
        text: 'What machine-readable marking and detectability of AI-generated audio, image, video and text mean for providers, and where they show up in a product.',
      },
      {
        title: 'The narrow cases',
        text: 'Emotion recognition, biometric categorisation, deepfakes and text published to inform the public on matters of public interest: what each covers, what it does not, and the exceptions.',
      },
      {
        title: 'Practical scenario exercise',
        text: 'Teams work through an illustrative product scenario and decide which questions apply, what to check and who owns it.',
      },
      {
        title: 'Action plan',
        text: 'A short list of next steps, owners and open questions to take back to your team and your legal counsel.',
      },
    ],
  },
  format: {
    title: 'Format',
    items: [
      'Delivered in English or Turkish',
      'The date and the format are agreed with you in advance',
      'Examples are illustrative; your own flows can be used as the scenario if agreed',
    ],
    literacy:
      'General AI literacy can be included as optional supporting context where it helps the group, but the focus stays on Article 50 transparency.',
    allPrices: 'All prices',
  },
  limitsTitle: 'Education, not legal advice',
  limits:
    'The workshop is education, not legal advice. It helps teams ask the right questions and prepare for a conversation with their legal counsel.',
  final: {
    title: 'Plan a workshop for your team.',
    text: 'Tell us who will attend, which products are in focus and your preferred language.',
    cta: 'Book a team workshop',
  },
} as const;

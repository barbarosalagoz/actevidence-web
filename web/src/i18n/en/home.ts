export const home = {
  meta: {
    title: 'ActEvidence · Practical AI Training & Responsible Adoption',
    description:
      'Practical corporate AI training, responsible adoption and evidence-based learning in English and Turkish for teams in Turkey and Europe. Explore proposed programs and scoped Article 50 transparency reviews.',
  },
  hero: {
    eyebrow: 'AI training · Responsible adoption',
    title: 'Build AI Capability Your Teams Can Actually Use.',
    lede: 'Practical AI training, responsible adoption and evidence-based learning for modern organizations.',
    primaryCta: 'Request Corporate Training',
    secondaryCta: 'Explore AI Transparency Review',
    note: 'English & Turkish · For organizations in Turkey and Europe',
  },
  path: {
    eyebrow: 'From understanding to practice',
    title: 'Learning that becomes a way of working.',
    items: [
      {
        title: 'Understand',
        text: 'Know where AI helps, where it falls short and when to ask for a human decision.',
      },
      {
        title: 'Apply',
        text: 'Practise with realistic tasks and build workflows your team can explain.',
      },
      {
        title: 'Evaluate',
        text: 'Check the output, document decisions and identify the next learning need.',
      },
    ],
    note: 'A proposed learning approach, adapted to your team. No customer results are implied.',
  },
  audiences: {
    eyebrow: 'Who we help',
    title: 'For people building AI capability across an organization.',
    items: [
      {
        title: 'HR & learning leaders',
        text: 'Plan learning around roles, team needs and observable progress.',
      },
      {
        title: 'Managers & business teams',
        text: 'Explore useful workflows with clear boundaries for safe use and human judgement.',
      },
      {
        title: 'SaaS & product teams',
        text: 'Build shared language around AI output quality, evaluation and transparency.',
      },
      {
        title: 'Training organizations',
        text: 'Explore bilingual workshops, instructor-led programs and curriculum collaboration.',
      },
    ],
  },
  programs: {
    eyebrow: 'Corporate training',
    title: 'Start with the work your team needs to do.',
    intro:
      'Three proposed program directions, scoped with you before delivery. Advanced technical topics depend on suitable specialists or partners.',
    cta: 'Explore programs & learning outcomes',
  },
  steps: {
    eyebrow: 'Evidence-based learning',
    title: 'A practical path from needs to next steps.',
    items: [
      {
        name: 'Define',
        text: 'Agree audience, tasks, current knowledge and a small set of learning objectives.',
      },
      {
        name: 'Practise',
        text: 'Work through guided examples using public or fictional material.',
      },
      {
        name: 'Reflect',
        text: 'Use short exercises and output reviews to discuss what participants can now do.',
      },
      {
        name: 'Take forward',
        text: 'Leave with agreed resources, workflow notes and an action plan.',
      },
    ],
  },
  reviewed: {
    eyebrow: 'Specialized technical service',
    title: 'AI transparency, with a clearly defined scope.',
    intro:
      'Alongside training, our Article 50 review records what a chat assistant shows on one public page in a desktop browser. Evidence is reviewed by a person before release.',
    items: [
      'One public page, loaded once in an isolated desktop browser',
      'A supported chat widget’s first visible message, header and launcher',
      'Masked evidence and a report in English and Turkish, after human approval',
    ],
    cta: 'Explore the review',
    pricingCta: 'Article 50 service pricing',
  },
  partnerships: {
    eyebrow: 'Collaboration',
    title: 'Bring practical AI learning to your community.',
    text: 'We welcome conversations with training providers, accelerators, technology teams and enterprise education collaborators. Joint delivery is agreed case by case.',
    cta: 'Explore collaboration models',
  },
  final: {
    title: 'What should your team be able to do with AI?',
    text: 'Tell us about your audience, learning needs and preferred language. We will discuss a suitable scope and proposal.',
    primaryCta: 'Request Corporate Training',
    secondaryCta: 'Discuss a partnership',
  },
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
} as const;

export const training = {
  meta: {
    title: 'Corporate AI Training',
    description:
      'Explore proposed corporate AI literacy, applied AI and LLM evaluation programs in English and Turkish. Audience, learning outcomes and delivery scope agreed by proposal.',
  },
  hero: {
    eyebrow: 'Corporate training',
    title: 'Practical AI learning, shaped around your team.',
    lede: 'Build a shared foundation, practise useful workflows and learn to question the output. We design the learning around your roles, starting point and goals.',
    cta: 'Request a training proposal',
  },
  audiences: {
    title: 'Designed for',
    items: ['HR & L&D', 'Team managers', 'Business teams', 'SaaS & product teams', 'Training organizations'],
  },
  programs: {
    title: 'Three proposed program directions',
    intro:
      'These are initial program outlines. Curriculum, trainer fit, language, schedule and fees are confirmed in writing before any booking. Advanced technical delivery depends on specialist or partner availability.',
    labels: {
      audience: 'For whom',
      objectives: 'Objectives',
      format: 'Proposed format',
      outcomes: 'Intended learning outcomes',
      deliverables: 'Proposed deliverables',
    },
    items: [
      {
        title: 'Enterprise AI Literacy & Safe Use',
        status: 'Proposed · scoped on request',
        audience: 'Employees, managers and HR/L&D teams building a shared AI foundation.',
        objectives:
          'Understand common AI capabilities and limitations; recognise sensitive information and situations requiring human judgement.',
        format:
          'An introductory instructor-led workshop with guided scenarios; duration and online or on-site delivery agreed in the proposal.',
        outcomes: [
          'Explain useful AI use cases and common failure modes in plain language.',
          'Choose public or fictional inputs and identify when to escalate a task.',
          'Review a generated answer for unsupported claims and missing context.',
        ],
        deliverables: [
          'Participant reference guide',
          'Scenario exercises and learning checks',
          'Draft team safe-use checklist for internal review',
        ],
      },
      {
        title: 'Applied AI for Business Teams',
        status: 'Proposed · scoped on request',
        audience: 'Operations, support, marketing and other business teams exploring everyday workflows.',
        objectives:
          'Break tasks into clear steps, practise prompting and build repeatable checks around AI-assisted work.',
        format:
          'A facilitated practical workshop or short series, using public or fictional documents; tools and prerequisites agreed in advance.',
        outcomes: [
          'Draft and refine a prompt with a clear task, context and output format.',
          'Compare outputs using a simple quality checklist.',
          'Document a workflow with a human review point and clear boundaries.',
        ],
        deliverables: [
          'Reusable prompt examples',
          'Workflow worksheet and output-review checklist',
          'Team action plan and resource list',
        ],
      },
      {
        title: 'LLM Evaluation & Responsible AI Foundations',
        status: 'Proposed · specialist/partner delivery to be confirmed',
        audience: 'SaaS, product and technical learning teams exploring evaluation concepts.',
        objectives:
          'Understand evaluation questions, small test sets and the limits of model-generated answers; connect responsible use to practical review habits.',
        format:
          'A foundations seminar and guided evaluation exercise. Coding labs or model-specific evaluation work require a suitable technical specialist; no delivery partner is confirmed.',
        outcomes: [
          'Define a task and observable criteria for assessing its output.',
          'Discuss a small illustrative test set and failure categories.',
          'Identify limitations and questions requiring technical or legal specialists.',
        ],
        deliverables: [
          'Illustrative evaluation worksheet',
          'Draft evaluation rubric',
          'Learning roadmap and specialist follow-up questions',
        ],
      },
    ],
  },
  approach: {
    title: 'Agree the learning evidence before the session.',
    text: 'We can use short diagnostic questions, guided exercises and participant reflection to see what learners understand and can apply. The proposal defines which activities and materials are included.',
    items: [
      'English or Turkish delivery',
      'Public or fictional practice material by default',
      'Audience, accessibility needs and tool access agreed in advance',
      'A custom proposal for every new corporate program',
    ],
  },
  workshop: {
    eyebrow: 'Existing scoped workshop',
    title: 'Article 50 team workshop',
    text: 'Our existing educational workshop focuses on Article 50 transparency questions, provider/deployer roles, illustrative scenarios and an action plan. The established half-day price below applies only to this workshop.',
    pricingLink: 'Article 50 service pricing',
  },
  limitsTitle: 'Learning with clear boundaries',
  limits:
    'Training is educational. Program outlines describe intended learning, not proven organizational results. Legal conclusions require qualified legal counsel. Advanced technical labs are offered only after suitable expertise and delivery arrangements are confirmed.',
  final: {
    title: 'Start with your learning needs.',
    text: 'Share the audience, approximate group size, preferred language, topics and timing. We will discuss a scope and proposal; no booking is made by sending an inquiry.',
    cta: 'Request a training proposal',
  },
} as const;

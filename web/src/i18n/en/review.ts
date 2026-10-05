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
  // What the implementation and the audit of 5 October 2026 support (docs/actevidence-capability-audit-2026-10-05.md).
  // Three kinds of check are kept apart: automated, judged by a person, declared by the client.
  covers: {
    title: 'What the review checks today',
    intro:
      'Three kinds of check, kept apart in the report: what our tool records, what a person judges from the evidence, and what you declare. Article references are draft mappings for review by qualified legal counsel, not legal conclusions.',
    groups: [
      {
        title: 'Automated check, then human review',
        items: [
          'First-message AI disclosure in a website chat assistant. We load one page of your public website in an isolated desktop browser, open the chat widget by its own launcher, and record whether the first visible message, the widget header or the launcher says the visitor is talking to an AI, in English, Dutch, French, Swedish or German. Article 50(1) read with Article 50(5), the timing element.',
          'Evidence you can check: a screenshot cropped to the widget with every image and staff name blacked out, the texts as shown, the page address, and a SHA-256 hash of each item.',
          'A person decides before anything is reported. Every observation waits in a review queue; a report is built only from observations a member of our team has approved, then approved against its hash and released with a typed confirmation, in English and Turkish. The reviewer is a member of the ActEvidence team; who that is, and their background, is on the About page.',
        ],
      },
      {
        title: 'Judged by a person from the evidence',
        items: [
          'Whether the disclosure is clear and distinguishable, and how it is placed, from the masked desktop screenshot and the recorded texts (Article 50(5)). Contrast, font size and screen-reader exposure are not measured.',
          'Your provider or deployer role for the reviewed system, written down as an assumption for confirmation with qualified legal counsel. The review does not determine roles.',
        ],
      },
      {
        title: 'Declared by you, not verified by us',
        items: [
          'Whether you use emotion recognition or biometric categorisation (Article 50(3)). A questionnaire records what you declare. Neither the questionnaire nor a website scan shows that such a feature is absent.',
          'Whether you publish deepfakes, or AI-generated or manipulated text to inform the public on matters of public interest (Article 50(4)). Where you declare such content, we check the disclosure you show for it. The paragraph has exceptions, for example content that has undergone human review or editorial control: we record which one you rely on, we do not decide whether it applies. This is not a general labelling requirement for all AI content.',
        ],
      },
    ],
    notCovered: {
      title: 'Not covered today',
      items: [
        'Mobile web viewports and native applications. A desktop browser result is not a mobile or app result.',
        'Pages beyond the one reviewed, logged-in areas, multi-step journeys, voice agents and telephone lines.',
        'Chat widgets that load late, on scroll or after cookie consent. When we see no widget, the report says none was seen in that load, not that there is no assistant.',
        'Disclosures in Turkish or in other languages outside the five above. A person reading the evidence can still note them.',
        'What the assistant says after a visitor writes to it. We never type into a chat.',
        'Machine-readable marking of AI-generated audio, image, video or text (Article 50(2)).',
      ],
    },
    planned: {
      title: 'Planned, not available today',
      items: [
        'Turkish disclosure wording in the automated check.',
        'A mobile web viewport in the automated check.',
        'Reading an AI-generated mark in image metadata. That would show a mark is present in a file; it would not cover audio, video or text, or the robustness and interoperability that Article 50(2) describes.',
      ],
    },
  },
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

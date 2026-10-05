// What the Article 50 Review is today, as the implementation supports it (docs/actevidence-capability-audit-2026-10-05.md):
// one public page, a desktop browser, a recognised chat widget, five disclosure languages, human review before release.
export const review = {
  meta: {
    title: 'Article 50 Review',
    // {Price} and {unit} are filled from src/config/pricing.ts (pages/article-50-review/description.ts).
    description:
      'A scoped Article 50 transparency review of the chat assistant on one public page of your website: an isolated desktop browser records what it shows, a member of our team reviews the evidence before release. {Price} {unit}, excl. VAT. Not legal advice.',
  },
  hero: {
    eyebrow: 'Article 50 Review',
    title: 'A scoped review of the chat assistant on one public web page.',
    lede: 'Our tool loads one page of your public website in an isolated desktop browser, opens the chat widget and records whether its first message says it is an AI. A member of our team reviews that evidence before anything is released. You get the observation, the evidence with hashes, and a report in English and Turkish.',
    cta: 'Request a scope check',
    sampleCta: 'See the sample report',
  },
  // The amounts are in src/config/pricing.ts; only the words around them live here.
  price: {
    label: 'Price',
    note: 'Subject to scope confirmation. The scope check confirms the page, the chat widget and the final price.',
    allPrices: 'All prices',
  },
  examples: {
    title: 'What one reviewed page can look like',
    note: 'Illustrative examples',
    items: [
      'The chat assistant on your public homepage',
      'The chat assistant on one help-centre or product page you name, on desktop web',
      'A widget from a vendor our tool recognises: Intercom, Tidio, Zendesk, Crisp, Tawk.to, Drift, LiveChat, HubSpot, Gorgias, Freshchat, Userlike or Trengo',
      'A first message in English, Dutch, French, Swedish, German or Turkish',
    ],
  },
  deliverablesTitle: 'What you receive',
  // Also shown on the home page. These are the sections of the report the pipeline releases today.
  deliverables: [
    {
      title: 'Report details',
      text: 'The reviewed page, the report and scan-request identifiers, the version, the dates it was built, approved and released, the engine version and the content hash.',
    },
    {
      title: 'The observation',
      text: 'Whether an AI assistant is likely and why, whether the first message, header or launcher discloses an AI, the disclosure phrase if one was seen, and the first message with detected names masked.',
    },
    {
      title: 'Evidence with hashes',
      text: 'A screenshot cropped to the widget with images and detected names blacked out, the page address and the recorded signals, each with its SHA-256.',
    },
    {
      title: 'Human review before release',
      text: 'A member of our team approves or rejects each observation. The report is built only from approved ones, approved against its content hash and released with a typed confirmation.',
    },
    {
      title: 'PDF in English and Turkish',
      text: 'The same content in either language, with the content hash on every page and the fixed scope and limitations sentence.',
    },
  ],
  // What the implementation and the audit of 5 October 2026 support. Two kinds of check are kept apart:
  // what the tool records and what a person decides. No declarations, roles or documents are taken in.
  covers: {
    title: 'What the review checks today',
    intro:
      'Two kinds of check, kept apart: what our tool records and what a member of our team decides. The automated check runs actevidence-engine 0.2.0. Article references are draft mappings for review by qualified legal counsel, not legal conclusions.',
    groups: [
      {
        title: 'Automated check',
        items: [
          'First-message AI disclosure in a website chat assistant. The tool loads one public page once in an isolated desktop browser, opens a chat widget it recognises by the widget’s own launcher, and records whether the first visible message, the widget header or the launcher says the visitor is talking to an AI, using phrase lists in English, Dutch, French, Swedish, German and Turkish. When none of those phrases is found, the observation says that no supported disclosure phrase was detected; it does not say that no disclosure was given. Article 50(1) read with Article 50(5), the timing element.',
          'Evidence you can check: a screenshot cropped to the widget with every image blacked out, the texts as shown, the page address, and a SHA-256 hash of each item.',
          'Names: a name the tool’s rules detect in the first message, header or launcher is replaced with [name] in the stored text and blacked out in the screenshot. When a greeting looks personal but the rules are not sure of the name, the suspect word is masked anyway, the whole first message and header are blacked out in the screenshot, and the reviewer sees that case first. A name with no introduction cue is not detected.',
        ],
      },
      {
        title: 'Human review before release',
        items: [
          'A member of our team reads the evidence and approves, rejects or sends back each observation. Nothing is released without an approval, and the released content is locked by its hash.',
          'The reviewer is a member of the ActEvidence team; who that is, and their background, is on the About page. The review does not record a separate clarity or accessibility judgement.',
        ],
      },
    ],
    notCovered: {
      title: 'Not covered today',
      items: [
        'Mobile web viewports and native applications. A desktop browser result is not a mobile or app result.',
        'Pages beyond the one reviewed, logged-in areas, multi-step journeys, voice agents and telephone lines.',
        'Chat widgets that load late, on scroll or after cookie consent, and widgets from vendors the tool does not recognise. When the tool sees no widget, the report says none was seen in that load, not that there is no assistant.',
        'Disclosures in languages outside the six above. A page that declares another language, or a greeting in another script, is recorded as not judged, for the reviewer to read.',
        'What the assistant says after a visitor writes to it. The tool never types into a chat.',
        'Provider or deployer roles, customer declarations and documentation. The report records none of these.',
        'Emotion recognition and biometric categorisation (Article 50(3)).',
        'Deepfake disclosure under Article 50(4), and the separate disclosure under the same paragraph of AI-generated or manipulated text published to inform the public on matters of public interest, whose exception covers text that has undergone human review or editorial control where a natural or legal person holds editorial responsibility for its publication.',
        'Machine-readable marking of AI-generated audio, image, video or text (Article 50(2)).',
      ],
    },
    planned: {
      title: 'Planned and recommended, not available today',
      items: [
        'On the roadmap: reading an AI-generated mark in image metadata. That would show that a mark is present in a file; it would not cover audio, video or text, or the robustness and interoperability that Article 50(2) describes.',
        'Recommended by the audit of 5 October 2026, not yet scheduled: a mobile web viewport in the automated check.',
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
        text: 'You name the public page with the chat assistant. We confirm the page, the widget and the price in writing.',
      },
      {
        title: 'Scan',
        text: 'Our tool loads the page once in an isolated desktop browser, opens the widget and records the first message, the header and the launcher, with a masked screenshot.',
      },
      {
        title: 'Review',
        text: 'A member of our team reads the evidence and approves or rejects the observation.',
      },
      {
        title: 'Release',
        text: 'The report is built from approved observations, approved against its hash and released. You receive the PDF in English and Turkish.',
      },
    ],
  },
  needs: {
    title: 'What we need from you',
    items: [
      'The public address of the page with the chat assistant',
      'The chat vendor, if you know it',
      'An email address for the report and for questions during the review',
    ],
    note: 'We do not need source code, credentials or personal data. A page behind a login cannot be reviewed today. Please do not send credentials through the contact form.',
  },
  limits: {
    title: 'What this review is and is not',
    // Shown after the approved sentence ui.reviewDisclaimer, so it does not repeat it.
    text: 'It reviews one public page in a desktop browser and nothing else. It is not a formal audit or a compliance certificate, and it does not determine whether your organisation complies with the AI Act. For legal conclusions, consult qualified legal counsel.',
  },
  support: {
    title: 'Optional re-check',
    text: 'If it helps, we can review the same page again after you change the first message. This is scoped and priced separately.',
  },
  final: {
    title: 'Start with a scope check.',
    text: 'Tell us the page you want reviewed. We reply with the proposed scope and the price.',
    cta: 'Request a scope check',
  },
} as const;

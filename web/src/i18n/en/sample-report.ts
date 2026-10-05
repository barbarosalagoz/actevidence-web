// A fictional release of the report the review produces today, in the layout of the PDF
// (report/src/actevidence_report/render.py, labels from locales/en.json). Every name, identifier, date,
// hash and observation below is invented for illustration. The observation sentence follows the engine's
// wording of engine 0.2.0 (engine/src/actevidence_engine/art50/finding.py).
export const sampleReport = {
  meta: {
    title: 'Sample Report',
    description:
      'A fictional release of the Article 50 findings and evidence report the review produces today: report details, one observation with its evidence hashes, and the scope sentence, in the layout of the PDF.',
  },
  hero: {
    eyebrow: 'Sample report',
    title: 'What the report looks like.',
    lede: 'A fictional release of the report the review produces today, in the layout of the PDF: report details, the observation for one public page, the evidence with hashes and the scope sentence. Invented data, not a real customer or a real result.',
    banner:
      'Example Retail and every identifier, date, hash and observation below are invented for illustration. This is not legal advice.',
  },
  labels: {
    bannerLead: 'Fictional example.',
    toc: 'Report sections',
    aboutReview: 'About the review',
    pageFooter: 'ActEvidence · actevidence.tech',
  },
  cover: {
    title: 'Article 50 Findings and Evidence Report',
    subtitle: 'EU AI Act · Article 50 transparency · example-retail.example',
    status: 'Released · Version 1',
    dates: 'Built: 2026-09-15 · Approved: 2026-09-16 · Released: 2026-09-16',
    hash: 'Content SHA-256 7c1f3a9e2b84d05f',
  },
  details: {
    title: 'Report details',
    rows: [
      ['Reviewed site', 'https://example-retail.example/'],
      ['Report', '6f1d2c3b-4a5e-4f60-9b7c-0d1e2f3a4b5c'],
      ['Scan request', 'a0b1c2d3-e4f5-4061-8a9b-c0d1e2f3a4b5'],
      ['Version', '1'],
      ['Built', '2026-09-15'],
      ['Approved', '2026-09-16 · staff'],
      ['Released', '2026-09-16 · staff'],
      ['Engine version', 'actevidence-engine 0.2.0'],
      ['Content SHA-256', '7c1f3a9e2b84d05f6e2a1b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d9e'],
    ],
    hashNote:
      'The hash identifies the exact content a person reviewed and approved. The same content always gives the same hash; any change gives a different one.',
  },
  method: {
    title: 'How the review was done',
    text: 'An isolated desktop browser loaded the page named above once, opened the chat widget by its own launcher and recorded its first message, header and launcher label as a visitor would see them. A member of the ActEvidence team reviewed that evidence and approved each finding before release. Each finding records what was observed on the date stated and nothing else. Names the tool’s rules detected were masked before anything was stored.',
  },
  limitations: {
    title: 'Scope and limitations',
    text: 'Educational and technical readiness review of the user-facing flow on the dates stated. Not legal advice, not a formal audit and not a certificate of compliance.',
  },
  findings: {
    title: 'Findings',
    heading: 'Finding 1 · trn_01',
    rows: [
      ['AI assistant likely', 'Yes'],
      ['AI disclosure in the first message', 'Absent'],
      ['Obvious to the visitor', 'No'],
      ['Confidence', '10/10'],
      ['Chat widget', 'intercom'],
      [
        'Observation',
        "On one desktop load of example-retail.example, the chat assistant's first message was 'Hi, I’m [name] from Example Retail. How can I help?'. No supported disclosure phrase was detected in that message, the widget's header or its launcher.",
      ],
      ['Disclosure phrase', '—'],
      ['First message (names masked)', 'Hi, I’m [name] from Example Retail. How can I help?'],
      ['Reviewed', '2026-09-16'],
    ],
  },
  evidence: {
    title: 'Evidence',
    items: [
      'Signals — on file, SHA-256 4e8b2c1d9f0a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a3b2c',
      'Page address — on file, SHA-256 1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f809',
      'Screenshot (masked) — on file, SHA-256 c0ffee1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
    ],
  },
  cta: {
    title: 'Want a report like this for your page?',
    lead: 'Start with a scope check.',
    // The amount is never typed here: {price} and {unit} come from src/config/pricing.ts.
    price: 'The Article 50 Review is {price} {unit}, excluding VAT.',
    button: 'Request a scope check',
  },
};

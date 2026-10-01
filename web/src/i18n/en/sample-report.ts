// A fictional report. Every name, date, observation and hash below is invented for illustration.
import type { Status } from '@/lib/status';

/** Language-neutral keys; the words shown for them are `sampleReport.priority`. */
export type Priority = 'high' | 'medium' | 'low' | 'none';

export interface Finding {
  id: string;
  question: string;
  basis: string;
  observation: string;
  evidence: string[];
  status: Status;
  priority: Priority;
}

export interface EvidenceNote {
  id: string;
  kind: string;
  where: string;
  captured: string;
  note: string;
  sha256: string;
}

export interface Action {
  id: string;
  title: string;
  detail: string;
  addresses: string[];
  owner: string;
  priority: Exclude<Priority, 'none'>;
}

const findings: Finding[] = [
  {
    id: 'AE-F-01',
    question:
      'Are people informed that they are interacting with an AI system, at the latest at the first interaction?',
    basis: 'Article 50(1), 50(5)',
    observation:
      'On web, the assistant opens with “Hi, I’m Robin from Example Retail. How can I help?” The first message does not say that Robin is an AI system.',
    evidence: ['EV-01', 'EV-02'],
    status: 'missing',
    priority: 'high',
  },
  {
    id: 'AE-F-02',
    question: 'Is the information provided in a clear and distinguishable manner?',
    basis: 'Article 50(5)',
    observation:
      'An “About our assistant” link in the chat footer explains that answers are AI-generated. It is small, low in the panel, and only visible after scrolling on smaller screens.',
    evidence: ['EV-02'],
    status: 'review',
    priority: 'high',
  },
  {
    id: 'AE-F-03',
    question: 'Is the information consistent across the channels where users meet the assistant?',
    basis: 'Article 50(1), 50(5)',
    observation: 'The mobile app widget shows neither the footer link nor any other statement about AI.',
    evidence: ['EV-03'],
    status: 'missing',
    priority: 'high',
  },
  {
    id: 'AE-F-04',
    question: 'Is the team relying on the “obvious from the context” exception, and is that decision recorded?',
    basis: 'Article 50(1)',
    observation:
      'The product team assumed the robot avatar makes the AI nature obvious. The assumption is not documented, and the avatar is not shown in the mobile widget.',
    evidence: ['EV-03', 'EV-05'],
    status: 'review',
    priority: 'medium',
  },
  {
    id: 'AE-F-05',
    question:
      'Who is the provider of the chat system, and what machine-readable marking of generated text is in place?',
    basis: 'Article 50(2)',
    observation:
      'Example Retail built the assistant on a third-party model and offers it under its own name. It may be the provider of the chat system for Article 50 purposes. The vendor documentation reviewed does not describe marking of text outputs.',
    evidence: ['EV-05'],
    status: 'review',
    priority: 'medium',
  },
  {
    id: 'AE-F-06',
    question: 'Does the reviewed flow involve emotion recognition or biometric categorisation?',
    basis: 'Article 50(3)',
    observation:
      'No. The assistant processes typed text only and does not use biometric data. Recorded to show the question was considered.',
    evidence: ['EV-05'],
    status: 'done',
    priority: 'none',
  },
  {
    id: 'AE-F-07',
    question: 'When a conversation is handed to a human agent, is the change made clear?',
    basis: 'Good practice, not an Article 50 requirement',
    observation: 'Yes. The panel shows “You are now chatting with Sam from our support team” with a distinct style.',
    evidence: ['EV-04'],
    status: 'done',
    priority: 'none',
  },
  {
    id: 'AE-F-08',
    question: 'Is there a record of what is disclosed, where and since when?',
    basis: 'Supports demonstrating what was done',
    observation: 'Yes. Disclosure wording changes are tracked in the product changelog with dates.',
    evidence: ['EV-05'],
    status: 'done',
    priority: 'none',
  },
];

const evidence: EvidenceNote[] = [
  {
    id: 'EV-01',
    kind: 'Screenshot',
    where: 'Web, desktop, help centre → chat launcher',
    captured: '2026-09-15 10:12 CEST',
    note: 'First assistant message on open, before any user input.',
    sha256: '3f9a1c…e21b',
  },
  {
    id: 'EV-02',
    kind: 'Screenshot + transcript',
    where: 'Web, 390 px viewport',
    captured: '2026-09-15 10:20 CEST',
    note: 'Full chat panel; footer link visible only after scrolling.',
    sha256: '8b04d2…7c9a',
  },
  {
    id: 'EV-03',
    kind: 'Screen recording',
    where: 'iOS app 4.12, support tab',
    captured: '2026-09-15 11:05 CEST',
    note: 'Widget from open to first reply; no AI statement, no avatar.',
    sha256: 'c51e77…04fd',
  },
  {
    id: 'EV-04',
    kind: 'Screenshot',
    where: 'Web, desktop',
    captured: '2026-09-15 11:30 CEST',
    note: 'Handover message to a human agent.',
    sha256: '1d6b90…a3e8',
  },
  {
    id: 'EV-05',
    kind: 'Document notes',
    where: 'Product brief, vendor documentation, changelog (shared by Example Retail)',
    captured: '2026-09-16',
    note: 'Role, model vendor, data processed, disclosure change history.',
    sha256: 'n/a (notes)',
  },
];

const actions: Action[] = [
  {
    id: 'A1',
    title: 'Say it is an AI system in the first message, on every channel',
    detail:
      'For example: “Hi, I’m Robin, Example Retail’s AI assistant.” Apply the same wording on web and in the app.',
    addresses: ['AE-F-01', 'AE-F-03'],
    owner: 'Product + Engineering',
    priority: 'high',
  },
  {
    id: 'A2',
    title: 'Make the statement visible without scrolling',
    detail: 'Move a short AI label into the chat header, and keep the “About our assistant” link as detail.',
    addresses: ['AE-F-02'],
    owner: 'UX',
    priority: 'high',
  },
  {
    id: 'A3',
    title: 'Confirm the provider role and text-marking approach',
    detail:
      'Ask the model vendor what machine-readable marking is applied to outputs, and confirm the role assumption with legal counsel.',
    addresses: ['AE-F-05'],
    owner: 'Compliance + Engineering',
    priority: 'medium',
  },
  {
    id: 'A4',
    title: 'Record the decision on the “obvious” exception',
    detail: 'Once A1 ships, note that the exception is no longer relied on, with the date.',
    addresses: ['AE-F-04'],
    owner: 'Compliance',
    priority: 'medium',
  },
  {
    id: 'A5',
    title: 'Re-check the flow after release',
    detail: 'Capture new evidence for web and app and update this report.',
    addresses: ['AE-F-01', 'AE-F-02', 'AE-F-03'],
    owner: 'Product',
    priority: 'low',
  },
];

export const sampleReport = {
  meta: {
    title: 'Sample Report',
    description:
      'A fictional Article 50 review report showing the structure: scope and role assumptions, reviewed flow, findings, evidence notes and prioritised actions.',
  },
  hero: {
    eyebrow: 'Sample report',
    title: 'What an Article 50 review report looks like.',
    lede: 'A complete, fictional report for an invented company. It shows the structure and the level of detail you can expect, not a real customer or a real result.',
    banner:
      'Example Retail, “Robin”, all dates, observations and evidence are invented for illustration. This is not legal advice.',
  },
  labels: {
    bannerLead: 'Fictional example.',
    reportTitlePrefix: 'Article 50 Review:',
    summary: {
      reportId: 'Report ID',
      client: 'Client',
      system: 'System',
      channels: 'Channels',
      markets: 'Markets',
      reviewed: 'Reviewed',
      version: 'Version',
    },
    counts: 'Findings by status',
    toc: 'Report sections',
    inScope: 'In scope',
    outOfScope: 'Out of scope',
    assumptions: 'Role assumptions (to confirm)',
    basis: 'Basis',
    evidence: 'Evidence',
    priority: 'Priority',
    evidenceTable: 'Evidence notes table',
    evidenceColumns: {
      id: 'ID',
      kind: 'Type',
      where: 'Where',
      captured: 'Captured',
      note: 'Note',
      sha256: 'SHA-256',
    },
    addresses: 'Addresses',
    owner: 'Owner:',
    aboutReview: 'About the review',
  },
  priority: { high: 'High', medium: 'Medium', low: 'Low', none: 'None' } satisfies Record<Priority, string>,
  header: {
    reportId: 'AE-SAMPLE-0001',
    client: 'Example Retail (fictional)',
    system: 'Help-centre chat assistant “Robin”',
    channels: 'Web (desktop, 390 px mobile viewport), iOS app 4.12',
    markets: 'EU',
    reviewed: '15–16 September 2026 (fictional)',
    version: 'v1.0',
  },
  scope: {
    title: 'Scope and role assumptions',
    inScope: [
      'The chat assistant from launcher to first reply, and handover to a human agent',
      'Web help centre and the support tab of the iOS app',
    ],
    outOfScope: ['Email support, marketing pages, AI-generated product images', 'Back-office tools used by agents'],
    assumptions: [
      'Example Retail deploys the assistant to its customers.',
      'Example Retail built the assistant on a third-party model and makes it available under its own name, so it may also be the provider of the chat system. To be confirmed with legal counsel.',
      'The assistant interacts directly with natural persons in the EU.',
    ],
  },
  flow: {
    title: 'Reviewed user-facing flow',
    steps: [
      { id: 'S1', text: 'User opens the help centre and selects “Chat with us”.' },
      { id: 'S2', text: 'The chat panel opens and the assistant sends its first message.' },
      { id: 'S3', text: 'User asks about a delayed order; the assistant replies.' },
      { id: 'S4', text: 'User asks for a person; the conversation is handed to a human agent.' },
      { id: 'S5', text: 'Same journey repeated in the iOS app support tab.' },
    ],
  },
  findings: { title: 'Findings', items: findings },
  evidence: { title: 'Evidence notes', items: evidence },
  actions: { title: 'Prioritised actions', items: actions },
  call: {
    title: 'Review call',
    text: 'A 45-minute call with product, UX, engineering and compliance to walk through the findings, agree owners for A1–A5 and list open questions for legal counsel.',
  },
  limits: {
    title: 'Limitations',
    text: 'This report records observations of the reviewed user-facing flow on the dates and channels stated. It is an educational and technical readiness review. It is not legal advice, not a formal audit and not a certificate of compliance.',
  },
  cta: {
    title: 'Want a report like this for your system?',
    lead: 'Start with a scope check.',
    // The amount is never typed here: {price} and {unit} come from src/config/pricing.ts.
    price: 'The Article 50 Review is {price} {unit}, excluding VAT.',
    button: 'Request a scope check',
  },
};

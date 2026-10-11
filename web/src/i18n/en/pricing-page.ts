// Words for the pricing page. Names, prices, units and notes are not here: they live in
// src/config/pricing.ts and the page reads them with usePricing(). Never type a price in this file.
export const pricingPage = {
  meta: {
    title: 'Article 50 Service Pricing',
    description:
      'Established prices for the Article 50 review, supervised free scan, implementation support and Article 50 workshop. Broader corporate AI training is quoted separately.',
  },
  hero: {
    eyebrow: 'Pricing',
    title: 'Article 50 services and established prices.',
    lede: 'These prices apply to our scoped Article 50 services. The new corporate AI programs use custom proposals; the workshop price below does not apply to them.',
  },
  list: {
    title: 'Services and prices',
  },
  /** One sentence per price, keyed by the price id in src/config/pricing.ts. */
  descriptions: {
    scan: 'Request a supervised first look by email. We confirm availability, the public page and supported widget before proceeding. This is not an instant self-service scan; a person reviews the evidence before release and delivery is arranged manually.',
    review:
      'The chat assistant on one public page of your website, recorded in an isolated desktop browser and reviewed by a member of our team. You receive the hash-locked findings and evidence report in English and Turkish.',
    additionalSystem: 'For each further page reviewed in the same engagement.',
    implementation:
      'We support your team while you change the first message, for example by reading the new wording or re-checking the page after release.',

    training:
      'The existing applied Article 50 workshop in English or Turkish. This fixed price applies only to that workshop; broader corporate AI programs are quoted separately.',
  },
  /** Future capabilities, listed without prices. */
  future: {
    title: 'Planned, not available and not priced yet',
    items: [
      'Monitoring: a repeat of the same review at an agreed interval. Automated change alerts do not exist.',
      'White label for agencies: an agency-branded report. Today every PDF carries the ActEvidence name.',
    ],
  },
  /** Shown under the Article 50 Review entry only. */
  reviewScopeLimits:
    'The review does not provide AI Act risk classification, data-governance audits, legal opinions or a compliance certificate. Legal conclusions require qualified legal counsel; broader assessments require appropriately qualified specialists.',
  how: {
    title: 'How pricing works',
    items: [
      'The price for a specific engagement is confirmed in writing before work begins.',
      'The scope check confirms the page, the chat widget and the final price.',
      'Nothing is booked or charged until you confirm.',
    ],
  },
  final: {
    title: 'Start with a scope check.',
    text: 'Tell us the page with the chat assistant you want reviewed. We reply with the proposed scope and the price.',
    cta: 'Request a scope check',
    reviewLink: 'About the Article 50 Review',
    trainingLink: 'Corporate training · request a proposal',
  },
} as const;

// Words for the pricing page. Names, prices, units and notes are not here: they live in
// src/config/pricing.ts and the page reads them with usePricing(). Never type a price in this file.
export const pricingPage = {
  meta: {
    title: 'Pricing',
    description:
      'What ActEvidence services cost: free scan, Article 50 Review, implementation support and team training. Confirmed in writing before work begins.',
  },
  hero: {
    eyebrow: 'Pricing',
    title: 'Every service and its price, on one page.',
    lede: 'Start with a free scan, or go straight to a review of one system. Each service is listed below with what it covers and what it costs.',
  },
  list: {
    title: 'Services and prices',
  },
  /** One sentence per price, keyed by the price id in src/config/pricing.ts. */
  descriptions: {
    scan: 'A first look at whether the chat assistant on your public homepage says it is an AI in its first message, reviewed by a member of our team before it is released.',
    review:
      'The chat assistant on one public page of your website, recorded in an isolated desktop browser and reviewed by a member of our team. You receive the hash-locked findings and evidence report in English and Turkish.',
    additionalSystem: 'For each further page reviewed in the same engagement.',
    implementation:
      'We support your team while you change the first message, for example by reading the new wording or re-checking the page after release.',

    training:
      'An applied Article 50 workshop for product, engineering, UX, support, marketing and compliance teams, in English or Turkish.',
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
    trainingLink: 'About team training',
  },
} as const;

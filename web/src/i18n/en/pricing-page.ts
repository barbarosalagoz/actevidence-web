// Words for the pricing page. Names, prices, units and notes are not here: they live in
// src/config/pricing.ts and the page reads them with usePricing(). Never type a price in this file.
export const pricingPage = {
  meta: {
    title: 'Pricing',
    description:
      'What ActEvidence services cost: free scan, Article 50 Review, implementation support, monitoring and team training. Confirmed in writing before work begins.',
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
    scan: 'A first look at how the AI assistant on your public website introduces itself, checked by a person before we send it to you.',
    review:
      'A person reviews one customer-facing AI system or flow as users see it, and you receive a findings and evidence report with prioritised actions.',
    additionalSystem: 'For each further system or flow reviewed in the same engagement.',
    implementation:
      'We support your team while you implement the actions, for example by reviewing revised disclosure wording or re-checking the flow after release.',
    monitoring: 'So you notice when a release changes what users see.',
    training:
      'An applied Article 50 workshop for product, engineering, UX, support, marketing and compliance teams, in English or Turkish.',
    whiteLabel: 'For agencies that deliver the report to their own clients under their own brand.',
  },
  /** Shown under the Article 50 Review entry only. */
  reviewScopeLimits:
    'The review does not provide AI Act risk classification, data-governance audits, legal opinions or a compliance certificate. Legal conclusions require qualified legal counsel; broader assessments require appropriately qualified specialists.',
  how: {
    title: 'How pricing works',
    items: [
      'The price for a specific engagement is confirmed in writing before work begins.',
      'The scope check confirms the system, the flow and the final price.',
      'Nothing is booked or charged until you confirm.',
    ],
  },
  final: {
    title: 'Start with a scope check.',
    text: 'Tell us which AI system or flow you want reviewed. We reply with the proposed scope and the price.',
    cta: 'Request a scope check',
    reviewLink: 'About the Article 50 Review',
    trainingLink: 'About team training',
  },
} as const;

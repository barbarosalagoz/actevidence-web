export const contact = {
  meta: {
    title: 'Training, Partnerships & Review Inquiries',
    description:
      'Discuss corporate AI training, education partnerships or a scoped Article 50 review with ActEvidence. No sensitive data required.',
    emailDescription:
      'Email ActEvidence about corporate AI training, education partnerships or a scoped Article 50 review. Two distinct inquiry journeys, no sensitive data required.',
  },
  hero: {
    eyebrow: 'Contact',
    title: 'Let’s start with what you need.',
    lede: 'Choose a training or partnership conversation, or ask about an Article 50 review. We reply by email to clarify the scope and next steps.',
  },
  journeys: {
    training: {
      title: 'Corporate training / partnership inquiry',
      text: 'Tell us about your audience, learning goals, approximate group size, preferred language and timing. For collaboration, add a short introduction to your organization and the model you have in mind.',
      subject: 'Corporate training / partnership inquiry',
      cta: 'Email about training or a partnership',
    },
    review: {
      title: 'Article 50 review inquiry',
      text: 'Share the public page address, the chat vendor if known and your target markets. We confirm the desktop/public-page/supported-widget scope, availability and price before proceeding. A free scan also starts with this email conversation.',
      subject: 'Article 50 review / free scan inquiry',
      cta: 'Email about an Article 50 review',
    },
  },
  email: {
    title: 'Email us',
    text: 'Write to us at',
    include: 'Useful to include:',
    items: [
      'whether you are interested in an Article 50 review or a team workshop',
      'your company and its website',
      'the AI product or system, and where users encounter it',
      'your target markets',
      'a few sentences on what you would like reviewed or covered',
    ],
    sensitive:
      'Please do not send sensitive personal data, credentials, or confidential technical material such as source code or internal documents.',
  },
  form: {
    legend: 'Your request',
    topic: {
      label: 'What are you interested in?',
      options: [
        { value: 'review', label: 'Article 50 review (scope check)' },
        { value: 'workshop', label: 'Team workshop' },
        { value: 'other', label: 'Something else' },
      ],
    },
    fields: {
      name: { label: 'Name', autocomplete: 'name' },
      email: { label: 'Work email', autocomplete: 'email', hint: 'We use this only to reply to your request.' },
      company: { label: 'Company', autocomplete: 'organization' },
      website: { label: 'Company website', autocomplete: 'url', hint: 'For example https://example.com' },
      system: { label: 'AI product or system', hint: 'For example “help-centre chat assistant”.' },
      touchpoint: {
        label: 'Where do users encounter it?',
        hint: 'For example the chat widget on your homepage or on a help-centre page.',
      },
      markets: { label: 'Target markets', hint: 'For example EU-wide, Germany and France, Türkiye and the EU.' },
      message: {
        label: 'What would you like reviewed?',
        workshopLabel: 'What would you like the workshop to cover?',
        hint: 'A few sentences are enough.',
      },
      consent: {
        label: 'I agree that ActEvidence may use the details in this form to reply to my request, as described in the',
      },
    },
    required: 'required',
    optional: 'optional for workshops and other requests',
    sensitive:
      'Please do not include sensitive personal data, credentials, or confidential technical material such as source code or internal documents.',
    submit: 'Send request',
    sending: 'Sending…',
    noscript: 'This form needs JavaScript for spam protection. You can also email us at',
  },
  errors: {
    required: 'This field is required.',
    too_short: 'Please add a little more detail.',
    too_long: 'This is too long. Please shorten it.',
    invalid_email: 'Enter an email address like name@company.com.',
    invalid_url: 'Enter a website address like example.com.',
    invalid_choice: 'Please choose one of the options.',
    consent_required: 'Please confirm that we may use these details to reply.',
  },
  states: {
    errorSummary: 'Please check the highlighted fields.',
    notConfigured: {
      title: 'This form is not connected yet',
      text: 'Your details passed validation, but nothing was sent and nothing was stored. Please email us instead at',
    },
    rateLimited: {
      title: 'Too many requests',
      text: 'Please wait a minute and try again, or email us at',
    },
    verification: {
      title: 'We could not verify this submission',
      text: 'Please complete the spam check and try again. If the problem continues, email us at',
    },
    tooFast: {
      title: 'That was quick',
      text: 'Please take a moment to review your details, then send the form again.',
    },
    failed: {
      title: 'Something went wrong',
      text: 'Your request was not sent. Please try again later or email us at',
    },
  },
  thanks: {
    meta: { title: 'Request received', description: 'Your request was sent to ActEvidence.' },
    title: 'Thank you. Your request was sent.',
    text: 'We will reply by email. If you need to add anything in the meantime, write to',
    next: 'While you wait, you can read the sample report.',
  },
  aside: {
    title: 'What happens next',
    items: [
      'We read your request and reply by email.',
      'We discuss the learning brief or review scope and propose next steps and pricing.',
      'Nothing is booked or charged until you confirm.',
    ],
    privacy: 'How we handle your details:',
    privacyLink: 'privacy notice',
    preferEmail: 'Prefer email?',
  },
} as const;

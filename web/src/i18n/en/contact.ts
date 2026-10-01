export const contact = {
  meta: {
    title: 'Request a review',
    description:
      'Request an Article 50 scope check or book a team workshop with ActEvidence. Short form, no sensitive data required.',
    emailDescription:
      'Request an Article 50 scope check or book a team workshop with ActEvidence by email. No sensitive data required.',
  },
  hero: {
    eyebrow: 'Contact',
    title: 'Request a review or a workshop.',
    lede: 'Tell us about the AI system or the team. We reply by email, usually with a few clarifying questions and a proposed scope.',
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
        hint: 'For example website chat, mobile app, phone line, generated images in the product.',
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
      'For a review, we propose the scope, the role assumptions and the price.',
      'Nothing is booked or charged until you confirm.',
    ],
    privacy: 'How we handle your details:',
    privacyLink: 'privacy notice',
    preferEmail: 'Prefer email?',
  },
} as const;
